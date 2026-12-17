/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko (src/tools/voikkovfstc.cpp).
 * Original Code Copyright (C) 2012 - 2019 Harri Pitkänen <hatapitk@iki.fi>.
 */

import type { CsrFst } from "./csr-fst.ts";
import { FINAL_SYMBOL, VFST_COOKIE1, VFST_COOKIE2 } from "./types.ts";
import { UnweightedTransducer } from "./unweighted-transducer.ts";

function encodeUtf8(str: string): Uint8Array {
    const bytes: number[] = [];
    for (let i = 0; i < str.length; i++) {
        let cp = str.charCodeAt(i);
        if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < str.length) {
            const lo = str.charCodeAt(i + 1);
            if (lo >= 0xdc00 && lo <= 0xdfff) {
                cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
                i++;
            }
        }
        if (cp < 0x80) {
            bytes.push(cp);
        } else if (cp < 0x800) {
            bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
        } else if (cp < 0x10000) {
            bytes.push(
                0xe0 | (cp >> 12),
                0x80 | ((cp >> 6) & 0x3f),
                0x80 | (cp & 0x3f),
            );
        } else {
            bytes.push(
                0xf0 | (cp >> 18),
                0x80 | ((cp >> 12) & 0x3f),
                0x80 | ((cp >> 6) & 0x3f),
                0x80 | (cp & 0x3f),
            );
        }
    }
    return Uint8Array.from(bytes);
}

function convertVfstSymbolName(sym: string): string {
    if (sym === "@0@") return "";
    if (sym === "@_SPACE_@") return " ";
    if (sym === "@_IDENTITY_SYMBOL_@" || sym === "@_UNKNOWN_SYMBOL_@") {
        return "#";
    }
    return sym;
}

function compareStringsByteOrder(a: string, b: string): number {
    if (a === b) return 0;
    const len = Math.min(a.length, b.length);
    for (let i = 0; i < len; i++) {
        const ca = a.charCodeAt(i);
        const cb = b.charCodeAt(i);
        if (ca !== cb) return ca < cb ? -1 : 1;
    }
    return a.length < b.length ? -1 : 1;
}

/**
 * Matches voikkovfstc.cpp `compareSymbolsForLookupOrder`:
 *   "" (epsilon) first, then `@...` flag diacritics, then normal chars, then `[...` multichars.
 */
function compareSymbolsForLookupOrder(a: string, b: string): number {
    if (a === b) return 0;
    if (a === "") return -1;
    if (b === "") return 1;
    const aIsFlag = a.charCodeAt(0) === 0x40;
    const bIsFlag = b.charCodeAt(0) === 0x40;
    if (aIsFlag && !bIsFlag) return -1;
    if (bIsFlag && !aIsFlag) return 1;
    const aIsMulti = a.charCodeAt(0) === 0x5b;
    const bIsMulti = b.charCodeAt(0) === 0x5b;
    if (aIsMulti && !bIsMulti) return 1;
    if (bIsMulti && !aIsMulti) return -1;
    if (aIsMulti || aIsFlag) {
        return compareStringsByteOrder(a.slice(1), b.slice(1));
    }
    return compareStringsByteOrder(a, b);
}

export interface WriteVfstOptions {
    littleEndian?: boolean;
}

export interface WriteVfstResult {
    readonly bytes: Uint8Array;
    readonly symbolCount: number;
    readonly stateCount: number;
    readonly transitionCount: number;
    readonly finalStateCount: number;
    readonly overflowCellCount: number;
}

export function writeVfst(
    fst: CsrFst,
    options: WriteVfstOptions = {},
): WriteVfstResult {
    const littleEndian = options.littleEndian ?? true;
    const { stateCount, isFinal, stateOffset, arcIn, arcOut, arcTarget } = fst;

    if (stateCount === 0) {
        throw new Error("Cannot serialize empty FST to VFST binary format");
    }

    // 1. Convert special symbol names, deduplicate, and sort into VFST lookup order
    const convertedNames = new Map<string, number>();
    const rawToConvertedIdx = new Uint16Array(fst.symbols.length);
    const uniqueSymbols: string[] = [];

    // Ensure epsilon "" is always present
    convertedNames.set("", 0);
    uniqueSymbols.push("");

    for (let i = 0; i < fst.symbols.length; i++) {
        const conv = convertVfstSymbolName(fst.symbols[i]!);
        if (conv === "[") {
            throw new Error("'[' is not a valid VFST symbol");
        }
        let idx = convertedNames.get(conv);
        if (idx === undefined) {
            idx = uniqueSymbols.length;
            convertedNames.set(conv, idx);
            uniqueSymbols.push(conv);
        }
        rawToConvertedIdx[i] = idx;
    }

    const sortedOrder = uniqueSymbols
        .map((text, origIdx) => ({ text, origIdx }))
        .sort((a, b) => compareSymbolsForLookupOrder(a.text, b.text));

    const convToNewSym = new Uint16Array(uniqueSymbols.length);
    const finalSymbols: string[] = new Array(sortedOrder.length);
    for (let newId = 0; newId < sortedOrder.length; newId++) {
        const item = sortedOrder[newId]!;
        convToNewSym[item.origIdx] = newId;
        finalSymbols[newId] = item.text;
    }

    const oldSymToNew = new Uint16Array(fst.symbols.length);
    for (let i = 0; i < fst.symbols.length; i++) {
        oldSymToNew[i] = convToNewSym[rawToConvertedIdx[i]!]!;
    }

    // 2. Ensure startState is placed at state 0
    const stateOrder = new Int32Array(stateCount);
    const oldStateToOrd = new Int32Array(stateCount);
    stateOrder[0] = fst.startState;
    oldStateToOrd[fst.startState] = 0;
    let ordCursor = 1;
    for (let s = 0; s < stateCount; s++) {
        if (s !== fst.startState) {
            stateOrder[ordCursor] = s;
            oldStateToOrd[s] = ordCursor;
            ordCursor++;
        }
    }

    // 3. Determine 8-byte cell offsets for each state
    const ordToCellOffset = new Uint32Array(stateCount);
    let currentCellOffset = 0;
    let overflowCellCount = 0;
    let finalStateCount = 0;
    let transitionCount = 0;

    for (let ord = 0; ord < stateCount; ord++) {
        const s = stateOrder[ord]!;
        ordToCellOffset[ord] = currentCellOffset;
        const outCount = stateOffset[s + 1]! - stateOffset[s]!;
        const isFin = isFinal[s] === 1;
        if (isFin) finalStateCount++;
        transitionCount += outCount;
        const tCount = outCount + (isFin ? 1 : 0);
        if (tCount === 0) {
            throw new Error(`Non-final state without outgoing transitions: ${s}`);
        }
        if (tCount <= 255) {
            currentCellOffset += tCount;
        } else {
            currentCellOffset += tCount + 1;
            overflowCellCount++;
        }
    }

    if (currentCellOffset > 0x00ffffff) {
        throw new Error(
            `VFST transition table exceeds 24-bit targetState limit (${currentCellOffset} cells)`,
        );
    }

    // 4. Encode symbol table and compute total binary buffer size
    const encodedSymbols = finalSymbols.map((s) => encodeUtf8(s));
    let symTableBytes = 2; // uint16 symbolCount
    for (const enc of encodedSymbols) {
        symTableBytes += enc.byteLength + 1; // NUL terminator
    }
    const headerPlusSyms = 16 + symTableBytes;
    const padding = headerPlusSyms % 8 === 0 ? 0 : 8 - (headerPlusSyms % 8);
    const transStartByte = headerPlusSyms + padding;
    const totalBytes = transStartByte + currentCellOffset * 8;

    const buffer = new Uint8Array(totalBytes);
    const view = new DataView(buffer.buffer);

    // 5. Write 16-byte header
    view.setUint32(0, VFST_COOKIE1, littleEndian);
    view.setUint32(4, VFST_COOKIE2, littleEndian);
    buffer[8] = 0x00; // unweighted

    // 6. Write symbol table
    let pos = 16;
    view.setUint16(pos, finalSymbols.length, littleEndian);
    pos += 2;
    for (const enc of encodedSymbols) {
        buffer.set(enc, pos);
        pos += enc.byteLength;
        buffer[pos++] = 0;
    }

    // 7. Write transition cells (padding bytes are already zeroed)
    pos = transStartByte;
    let scratchCap = 64;
    let sInBuf = new Uint16Array(scratchCap);
    let sOutBuf = new Uint16Array(scratchCap);
    let sTgtBuf = new Uint32Array(scratchCap);
    let sRankBuf = new Uint32Array(scratchCap);

    const ensureScratch = (needed: number): void => {
        if (needed <= scratchCap) return;
        while (scratchCap < needed) scratchCap *= 2;
        sInBuf = new Uint16Array(scratchCap);
        sOutBuf = new Uint16Array(scratchCap);
        sTgtBuf = new Uint32Array(scratchCap);
        sRankBuf = new Uint32Array(scratchCap);
    };

    const writeCellLe = (
        symIn: number,
        symOut: number,
        targetOff: number,
        more: number,
    ): void => {
        buffer[pos] = symIn & 0xff;
        buffer[pos + 1] = symIn >>> 8;
        buffer[pos + 2] = symOut & 0xff;
        buffer[pos + 3] = symOut >>> 8;
        buffer[pos + 4] = targetOff & 0xff;
        buffer[pos + 5] = (targetOff >>> 8) & 0xff;
        buffer[pos + 6] = (targetOff >>> 16) & 0xff;
        buffer[pos + 7] = more & 0xff;
        pos += 8;
    };

    const writeCellBe = (
        symIn: number,
        symOut: number,
        targetOff: number,
        more: number,
    ): void => {
        view.setUint16(pos, symIn, false);
        view.setUint16(pos + 2, symOut, false);
        view.setUint32(
            pos + 4,
            (((targetOff & 0x00ffffff) << 8) | (more & 0xff)) >>> 0,
            false,
        );
        pos += 8;
    };

    const writeCell = littleEndian ? writeCellLe : writeCellBe;

    const writeOverflowCell = (more: number): void => {
        view.setUint32(pos, more >>> 0, littleEndian);
        view.setUint32(pos + 4, 0, littleEndian);
        pos += 8;
    };

    const sortScratch = (count: number): void => {
        // Insertion sort for small states (99% of multi-transition states),
        // Shell sort for large states — zero object allocations.
        if (count <= 24) {
            for (let i = 1; i < count; i++) {
                const r = sRankBuf[i]!;
                const si = sInBuf[i]!;
                const so = sOutBuf[i]!;
                const st = sTgtBuf[i]!;
                let j = i - 1;
                while (j >= 0) {
                    const rj = sRankBuf[j]!;
                    if (
                        rj < r ||
                        (rj === r &&
                            (sOutBuf[j]! < so ||
                                (sOutBuf[j] === so && sTgtBuf[j]! <= st)))
                    ) {
                        break;
                    }
                    sRankBuf[j + 1] = rj;
                    sInBuf[j + 1] = sInBuf[j]!;
                    sOutBuf[j + 1] = sOutBuf[j]!;
                    sTgtBuf[j + 1] = sTgtBuf[j]!;
                    j--;
                }
                sRankBuf[j + 1] = r;
                sInBuf[j + 1] = si;
                sOutBuf[j + 1] = so;
                sTgtBuf[j + 1] = st;
            }
            return;
        }
        // Shell sort (Ciura gap sequence extended) for larger states
        let gap = 1;
        while (gap < count) gap = gap * 3 + 1;
        while ((gap = Math.floor(gap / 3)) >= 1) {
            for (let i = gap; i < count; i++) {
                const r = sRankBuf[i]!;
                const si = sInBuf[i]!;
                const so = sOutBuf[i]!;
                const st = sTgtBuf[i]!;
                let j = i - gap;
                while (j >= 0) {
                    const rj = sRankBuf[j]!;
                    if (
                        rj < r ||
                        (rj === r &&
                            (sOutBuf[j]! < so ||
                                (sOutBuf[j] === so && sTgtBuf[j]! <= st)))
                    ) {
                        break;
                    }
                    sRankBuf[j + gap] = rj;
                    sInBuf[j + gap] = sInBuf[j]!;
                    sOutBuf[j + gap] = sOutBuf[j]!;
                    sTgtBuf[j + gap] = sTgtBuf[j]!;
                    j -= gap;
                }
                sRankBuf[j + gap] = r;
                sInBuf[j + gap] = si;
                sOutBuf[j + gap] = so;
                sTgtBuf[j + gap] = st;
            }
        }
    };

    for (let ord = 0; ord < stateCount; ord++) {
        const s = stateOrder[ord]!;
        const start = stateOffset[s]!;
        const end = stateOffset[s + 1]!;
        const outCount = end - start;
        const isFin = isFinal[s] === 1;
        const tCount = outCount + (isFin ? 1 : 0);

        // Ultra-fast path for single-transition states (~75% of all states)
        if (tCount === 1) {
            if (isFin) {
                writeCell(FINAL_SYMBOL, 0, 0, 0);
            } else {
                writeCell(
                    oldSymToNew[arcIn[start]!]!,
                    oldSymToNew[arcOut[start]!]!,
                    ordToCellOffset[oldStateToOrd[arcTarget[start]!]!]!,
                    0,
                );
            }
            continue;
        }

        ensureScratch(tCount);
        let idx = 0;
        for (let e = start; e < end; e++) {
            const si = oldSymToNew[arcIn[e]!]!;
            sInBuf[idx] = si;
            sOutBuf[idx] = oldSymToNew[arcOut[e]!]!;
            sTgtBuf[idx] = ordToCellOffset[oldStateToOrd[arcTarget[e]!]!]!;
            sRankBuf[idx] = si === 0 ? 0 : si + 1;
            idx++;
        }
        if (isFin) {
            sInBuf[idx] = FINAL_SYMBOL;
            sOutBuf[idx] = 0;
            sTgtBuf[idx] = 0;
            sRankBuf[idx] = 1;
            idx++;
        }

        sortScratch(tCount);

        writeCell(
            sInBuf[0]!,
            sOutBuf[0]!,
            sTgtBuf[0]!,
            tCount > 255 ? 255 : tCount - 1,
        );
        if (tCount > 255) {
            writeOverflowCell(tCount - 1);
        }
        for (let ti = 1; ti < tCount; ti++) {
            writeCell(sInBuf[ti]!, sOutBuf[ti]!, sTgtBuf[ti]!, 0);
        }
    }

    return {
        bytes: buffer,
        symbolCount: finalSymbols.length,
        stateCount,
        transitionCount,
        finalStateCount,
        overflowCellCount,
    };
}

export function toUnweightedTransducer(fst: CsrFst): UnweightedTransducer {
    const { bytes } = writeVfst(fst);
    return new UnweightedTransducer(bytes);
}
