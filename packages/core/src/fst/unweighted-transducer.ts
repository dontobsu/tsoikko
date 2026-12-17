/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko (src/fst/Transducer.cpp, src/fst/UnweightedTransducer.cpp).
 * Original Code Copyright (C) 2012 - 2015 Harri Pitkänen <hatapitk@iki.fi>.
 */

import type { Configuration } from "./configuration.ts";
import {
    FINAL_SYMBOL,
    FLAG_VALUE_ANY,
    FLAG_VALUE_NEUTRAL,
    FlagOperation,
    type FlagOperationValue,
    MAX_LOOP_COUNT,
    type OpFeatureValue,
    VFST_COOKIE1,
    VFST_COOKIE2,
} from "./types.ts";

function decodeUtf8(bytes: Uint8Array, start: number, end: number): string {
    let out = "";
    let i = start;
    while (i < end) {
        const b0 = bytes[i++]!;
        if (b0 < 0x80) {
            out += String.fromCharCode(b0);
        } else if ((b0 & 0xe0) === 0xc0) {
            const b1 = bytes[i++]! & 0x3f;
            out += String.fromCharCode(((b0 & 0x1f) << 6) | b1);
        } else if ((b0 & 0xf0) === 0xe0) {
            const b1 = bytes[i++]! & 0x3f;
            const b2 = bytes[i++]! & 0x3f;
            out += String.fromCharCode(((b0 & 0x0f) << 12) | (b1 << 6) | b2);
        } else {
            const b1 = bytes[i++]! & 0x3f;
            const b2 = bytes[i++]! & 0x3f;
            const b3 = bytes[i++]! & 0x3f;
            const cp = ((b0 & 0x07) << 18) | (b1 << 12) | (b2 << 6) | b3;
            out += String.fromCodePoint(cp);
        }
    }
    return out;
}

function parseDiacriticOperation(
    symbol: string,
    features: Map<string, number>,
    values: Map<string, number>,
): OpFeatureValue {
    let op: FlagOperationValue;
    switch (symbol.charCodeAt(1)) {
        case 0x50: // 'P'
            op = FlagOperation.P;
            break;
        case 0x43: // 'C'
            op = FlagOperation.C;
            break;
        case 0x55: // 'U'
            op = FlagOperation.U;
            break;
        case 0x52: // 'R'
            op = FlagOperation.R;
            break;
        case 0x44: // 'D'
            op = FlagOperation.D;
            break;
        default:
            op = FlagOperation.D;
            break;
    }

    if (symbol.length <= 4) {
        throw new Error(`Malformed flag diacritic: ${symbol}`);
    }

    const featureAndValue = symbol.slice(3, symbol.length - 1);
    const dotPos = featureAndValue.indexOf(".");
    const featureStr =
        dotPos === -1 ? featureAndValue : featureAndValue.slice(0, dotPos);
    const valueStr =
        dotPos === -1 ? "@" : featureAndValue.slice(dotPos + 1);

    let feature = features.get(featureStr);
    if (feature === undefined) {
        feature = features.size;
        features.set(featureStr, feature);
    }

    let value = values.get(valueStr);
    if (value === undefined) {
        value = values.size;
        values.set(valueStr, value);
    }

    return { op, feature, value };
}

export interface UnweightedTransducerData {
    readonly symbolToString: readonly string[];
    readonly firstNormalChar: number;
    readonly firstMultiChar: number;
    readonly flagDiacriticFeatureCount: number;
    readonly symbolToDiacritic: readonly OpFeatureValue[];
    readonly stringToSymbol: ReadonlyMap<number, number>;
    readonly symIn: Uint16Array;
    readonly symOut: Uint16Array;
    readonly targetState: Uint32Array;
    readonly moreTransitions: Uint8Array;
    readonly overflowCounts: ReadonlyMap<number, number>;
    readonly isSorted?: boolean;
    /** Optional precomputed read-only lookahead masks (e.g. backed by a `SharedArrayBuffer`). */
    readonly maskLo?: Uint32Array;
    readonly maskHi?: Uint32Array;
    readonly maskMeta?: Uint8Array;
}

const BMP_LUT_SIZE = 0x0530;

export class UnweightedTransducer {
    readonly symbolToString: readonly string[];
    readonly symbolStringLength: Uint16Array;
    readonly firstNormalChar: number;
    readonly firstMultiChar: number;
    readonly unknownSymbolOrdinal: number;
    readonly flagDiacriticFeatureCount: number;
    readonly symbolToDiacritic: readonly OpFeatureValue[];
    readonly stringToSymbol: ReadonlyMap<number, number>;

    readonly symIn: Uint16Array;
    readonly symOut: Uint16Array;
    readonly targetState: Uint32Array;
    readonly moreTransitions: Uint8Array;
    readonly overflowCounts: ReadonlyMap<number, number>;

    private readonly bmpToSymbol: Uint16Array;
    private readonly flagOp: Uint8Array;
    private readonly flagFeature: Uint16Array;
    private readonly flagValue: Uint16Array;
    private readonly isSorted: boolean;

    // 64-bit lookahead bit tables (bit 0 of Lo = FINAL, bits 1..63 = normal symbols mod 63)
    private readonly symToBitLo: Uint32Array;
    private readonly symToBitHi: Uint32Array;

    // Lazy per-state 1-symbol lookahead masks (0 = uncomputed, 1 = computing, 2 = ready)
    private readonly maskLo: Uint32Array;
    private readonly maskHi: Uint32Array;
    private readonly maskMeta: Uint8Array;

    constructor(
        data: Uint8Array | ArrayBuffer | SharedArrayBuffer | UnweightedTransducerData,
    ) {
        let sortedHint: boolean | undefined;
        let providedMaskLo: Uint32Array | undefined;
        let providedMaskHi: Uint32Array | undefined;
        let providedMaskMeta: Uint8Array | undefined;
        if (
            data instanceof Uint8Array ||
            data instanceof ArrayBuffer ||
            !("symIn" in data)
        ) {
            const parsed = UnweightedTransducer.parseBinary(
                data instanceof Uint8Array ? data : new Uint8Array(data),
            );
            this.symbolToString = parsed.symbolToString;
            this.firstNormalChar = parsed.firstNormalChar;
            this.firstMultiChar = parsed.firstMultiChar;
            this.flagDiacriticFeatureCount = parsed.flagDiacriticFeatureCount;
            this.symbolToDiacritic = parsed.symbolToDiacritic;
            this.stringToSymbol = parsed.stringToSymbol;
            this.symIn = parsed.symIn;
            this.symOut = parsed.symOut;
            this.targetState = parsed.targetState;
            this.moreTransitions = parsed.moreTransitions;
            this.overflowCounts = parsed.overflowCounts;
            sortedHint = parsed.isSorted;
        } else {
            this.symbolToString = data.symbolToString;
            this.firstNormalChar = data.firstNormalChar;
            this.firstMultiChar = data.firstMultiChar;
            this.flagDiacriticFeatureCount = data.flagDiacriticFeatureCount;
            this.symbolToDiacritic = data.symbolToDiacritic;
            this.stringToSymbol = data.stringToSymbol;
            this.symIn = data.symIn;
            this.symOut = data.symOut;
            this.targetState = data.targetState;
            this.moreTransitions = data.moreTransitions;
            this.overflowCounts = data.overflowCounts;
            sortedHint = data.isSorted;
            providedMaskLo = data.maskLo;
            providedMaskHi = data.maskHi;
            providedMaskMeta = data.maskMeta;
        }

        const symCount = this.symbolToString.length;
        this.unknownSymbolOrdinal = symCount;
        this.symbolStringLength = new Uint16Array(symCount);
        for (let i = 0; i < symCount; i++) {
            this.symbolStringLength[i] = this.symbolToString[i]!.length;
        }

        // O(1) BMP symbol lookup table (covers Basic Latin, Latin-1/Ext, Cyrillic)
        const bmpToSymbol = new Uint16Array(BMP_LUT_SIZE);
        for (const [cp, sym] of this.stringToSymbol) {
            if (cp >= 0 && cp < BMP_LUT_SIZE) {
                bmpToSymbol[cp] = sym;
            }
        }
        this.bmpToSymbol = bmpToSymbol;

        // Flat typed arrays for flag diacritic operations (no object deref in hot loop)
        const flagCount = this.symbolToDiacritic.length;
        const flagOp = new Uint8Array(flagCount);
        const flagFeature = new Uint16Array(flagCount);
        const flagValue = new Uint16Array(flagCount);
        for (let i = 0; i < flagCount; i++) {
            const ofv = this.symbolToDiacritic[i]!;
            flagOp[i] = ofv.op;
            flagFeature[i] = ofv.feature;
            flagValue[i] = ofv.value;
        }
        this.flagOp = flagOp;
        this.flagFeature = flagFeature;
        this.flagValue = flagValue;

        // 64-bit lookahead bit mapping (bit 0 = FINAL, bits 1..63 = symbols >= firstNormalChar)
        const symToBitLo = new Uint32Array(symCount + 1);
        const symToBitHi = new Uint32Array(symCount + 1);
        const fnc = this.firstNormalChar;
        if (fnc > 0) {
            for (let s = fnc; s < symCount; s++) {
                const bit = 1 + ((s - fnc) % 63);
                if (bit < 32) {
                    symToBitLo[s] = (1 << bit) >>> 0;
                } else {
                    symToBitHi[s] = (1 << (bit - 32)) >>> 0;
                }
            }
        }
        this.symToBitLo = symToBitLo;
        this.symToBitHi = symToBitHi;

        const cellCount = this.symIn.length;
        this.maskLo =
            providedMaskLo !== undefined && providedMaskLo.length === cellCount
                ? providedMaskLo
                : new Uint32Array(cellCount);
        this.maskHi =
            providedMaskHi !== undefined && providedMaskHi.length === cellCount
                ? providedMaskHi
                : new Uint32Array(cellCount);
        this.maskMeta =
            providedMaskMeta !== undefined && providedMaskMeta.length === cellCount
                ? providedMaskMeta
                : new Uint8Array(cellCount);

        this.isSorted =
            sortedHint ??
            UnweightedTransducer.checkSorted(
                this.symIn,
                this.moreTransitions,
                this.overflowCounts,
            );
    }

    private static checkSorted(
        symIn: Uint16Array,
        moreTransitions: Uint8Array,
        overflowCounts: ReadonlyMap<number, number>,
    ): boolean {
        const len = symIn.length;
        let cell = 0;
        while (cell < len) {
            const more = moreTransitions[cell]!;
            let endCell: number;
            let hasOverflow = false;
            if (more === 255) {
                const ov = overflowCounts.get(cell + 1);
                if (ov === undefined) return false;
                endCell = cell + ov + 1;
                hasOverflow = true;
            } else {
                endCell = cell + more;
            }
            if (endCell >= len) return false;
            let prevRank = -1;
            for (let c = cell; c <= endCell; c++) {
                if (hasOverflow && c === cell + 1) continue;
                const s = symIn[c]!;
                const rank = s === 0 ? 0 : s === FINAL_SYMBOL ? 1 : s + 1;
                if (rank < prevRank) return false;
                prevRank = rank;
            }
            cell = endCell + 1;
        }
        return true;
    }

    static parseBinary(bytes: Uint8Array): UnweightedTransducerData {
        if (bytes.byteLength < 18) {
            throw new Error("Unweighted transducer data is too short");
        }
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

        let littleEndian: boolean;
        if (
            view.getUint32(0, true) === VFST_COOKIE1 &&
            view.getUint32(4, true) === VFST_COOKIE2
        ) {
            littleEndian = true;
        } else if (
            view.getUint32(0, false) === VFST_COOKIE1 &&
            view.getUint32(4, false) === VFST_COOKIE2
        ) {
            littleEndian = false;
        } else {
            throw new Error("Unknown byte order or file type");
        }

        if (bytes[8] === 0x01) {
            throw new Error("Expected unweighted but got weighted transducer");
        }

        let offset = 16;
        const symbolCount = view.getUint16(offset, littleEndian);
        offset += 2;

        const symbolToString: string[] = [];
        const symbolToDiacritic: OpFeatureValue[] = [];
        const stringToSymbol = new Map<number, number>();
        const features = new Map<string, number>();
        const values = new Map<string, number>();
        values.set("", FLAG_VALUE_NEUTRAL);
        values.set("@", FLAG_VALUE_ANY);

        let firstNormalChar = 0;
        let firstMultiChar = 0;

        for (let i = 0; i < symbolCount; i++) {
            let end = offset;
            while (end < bytes.byteLength && bytes[end] !== 0) {
                end++;
            }
            const symStr = i === 0 ? "" : decodeUtf8(bytes, offset, end);
            symbolToString.push(symStr);

            if (i === 0) {
                symbolToDiacritic.push({
                    op: FlagOperation.P,
                    feature: 0,
                    value: 0,
                });
                offset += 1;
            } else {
                if (firstNormalChar === 0) {
                    if (symStr.charCodeAt(0) === 0x40 /* '@' */) {
                        symbolToDiacritic.push(
                            parseDiacriticOperation(symStr, features, values),
                        );
                    } else {
                        firstNormalChar = i;
                    }
                } else if (
                    firstMultiChar === 0 &&
                    symStr.charCodeAt(0) === 0x5b /* '[' */
                ) {
                    firstMultiChar = i;
                }

                if (firstNormalChar > 0 && firstMultiChar === 0) {
                    const cp = symStr.codePointAt(0);
                    if (cp !== undefined) {
                        stringToSymbol.set(cp, i);
                    }
                }
                offset = end + 1;
            }
        }

        const partial = offset % 8;
        if (partial > 0) {
            offset += 8 - partial;
        }

        const remainingBytes = bytes.byteLength - offset;
        if (remainingBytes < 0 || remainingBytes % 8 !== 0) {
            throw new Error("Corrupted VFST transition table alignment");
        }
        const cellCount = remainingBytes / 8;

        const symIn = new Uint16Array(cellCount);
        const symOut = new Uint16Array(cellCount);
        const targetState = new Uint32Array(cellCount);
        const moreTransitions = new Uint8Array(cellCount);
        const overflowCounts = new Map<number, number>();

        let isSorted = true;
        let stateRemaining = 0;
        let waitingOverflowCount = false;
        let prevRank = -1;

        if (littleEndian) {
            let nextIsOverflow = false;
            let cellOff = offset;
            for (let i = 0; i < cellCount; i++, cellOff += 8) {
                if (nextIsOverflow) {
                    const ov =
                        (bytes[cellOff]! |
                            (bytes[cellOff + 1]! << 8) |
                            (bytes[cellOff + 2]! << 16) |
                            (bytes[cellOff + 3]! << 24)) >>>
                        0;
                    overflowCounts.set(i, ov);
                    stateRemaining = ov;
                    waitingOverflowCount = false;
                    nextIsOverflow = false;
                } else {
                    const sIn = bytes[cellOff]! | (bytes[cellOff + 1]! << 8);
                    symIn[i] = sIn;
                    symOut[i] = bytes[cellOff + 2]! | (bytes[cellOff + 3]! << 8);
                    targetState[i] =
                        bytes[cellOff + 4]! |
                        (bytes[cellOff + 5]! << 8) |
                        (bytes[cellOff + 6]! << 16);
                    const more = bytes[cellOff + 7]!;
                    moreTransitions[i] = more;
                    const rank = sIn === 0 ? 0 : sIn === FINAL_SYMBOL ? 1 : sIn + 1;
                    if (stateRemaining === 0 && !waitingOverflowCount) {
                        prevRank = rank;
                        if (more === 0xff) {
                            waitingOverflowCount = true;
                            nextIsOverflow = true;
                        } else {
                            stateRemaining = more;
                        }
                    } else {
                        if (rank < prevRank) isSorted = false;
                        prevRank = rank;
                        stateRemaining--;
                    }
                }
            }
        } else {
            let nextIsOverflow = false;
            for (let i = 0; i < cellCount; i++) {
                const cellOff = offset + i * 8;
                if (nextIsOverflow) {
                    const ov = view.getUint32(cellOff, false);
                    overflowCounts.set(i, ov);
                    stateRemaining = ov;
                    waitingOverflowCount = false;
                    nextIsOverflow = false;
                } else {
                    const sIn = view.getUint16(cellOff, false);
                    symIn[i] = sIn;
                    symOut[i] = view.getUint16(cellOff + 2, false);
                    const info = view.getUint32(cellOff + 4, false);
                    const target = info >>> 8;
                    const more = info & 0xff;
                    targetState[i] = target;
                    moreTransitions[i] = more;
                    const rank = sIn === 0 ? 0 : sIn === FINAL_SYMBOL ? 1 : sIn + 1;
                    if (stateRemaining === 0 && !waitingOverflowCount) {
                        prevRank = rank;
                        if (more === 0xff) {
                            waitingOverflowCount = true;
                            nextIsOverflow = true;
                        } else {
                            stateRemaining = more;
                        }
                    } else {
                        if (rank < prevRank) isSorted = false;
                        prevRank = rank;
                        stateRemaining--;
                    }
                }
            }
        }

        if (stateRemaining !== 0 || waitingOverflowCount) {
            isSorted = false;
        }

        return {
            symbolToString,
            firstNormalChar,
            firstMultiChar,
            flagDiacriticFeatureCount: features.size,
            symbolToDiacritic,
            stringToSymbol,
            symIn,
            symOut,
            targetState,
            moreTransitions,
            overflowCounts,
            isSorted,
        };
    }

    getFlagDiacriticFeatureCount(): number {
        return this.flagDiacriticFeatureCount;
    }

    /**
     * Packs transition tables (and optionally precomputed read-only lookahead masks)
     * into a `SharedArrayBuffer`-backed `UnweightedTransducerData` object that can be
     * passed to worker threads via `postMessage()` without duplicating FST memory.
     */
    toSharedData(options?: {
        readonly precomputeLookahead?: boolean;
    }): UnweightedTransducerData {
        if (typeof SharedArrayBuffer === "undefined") {
            throw new Error("SharedArrayBuffer is not available in this runtime");
        }
        const precompute = options?.precomputeLookahead ?? true;
        const n = this.symIn.length;

        if (precompute) {
            let cell = 0;
            while (cell < n) {
                if (this.maskMeta[cell]! < 2) {
                    this.computeLookaheadMask(cell);
                }
                const more = this.moreTransitions[cell]!;
                cell =
                    more === 255
                        ? cell + this.overflowCounts.get(cell + 1)! + 2
                        : cell + more + 1;
            }
        }

        // Byte layout (all 4-byte aligned first, then 2-byte, then 1-byte)
        const targetBytes = n * 4;
        const maskLoBytes = precompute ? n * 4 : 0;
        const maskHiBytes = precompute ? n * 4 : 0;
        const symInBytes = n * 2;
        const symOutBytes = n * 2;
        const moreBytes = n;
        const maskMetaBytes = precompute ? n : 0;
        const totalBytes =
            targetBytes +
            maskLoBytes +
            maskHiBytes +
            symInBytes +
            symOutBytes +
            moreBytes +
            maskMetaBytes;

        const sab = new SharedArrayBuffer(totalBytes);
        let offset = 0;
        const targetState = new Uint32Array(sab, offset, n);
        targetState.set(this.targetState);
        offset += targetBytes;

        let maskLo: Uint32Array | undefined;
        let maskHi: Uint32Array | undefined;
        if (precompute) {
            maskLo = new Uint32Array(sab, offset, n);
            maskLo.set(this.maskLo);
            offset += maskLoBytes;
            maskHi = new Uint32Array(sab, offset, n);
            maskHi.set(this.maskHi);
            offset += maskHiBytes;
        }

        const symIn = new Uint16Array(sab, offset, n);
        symIn.set(this.symIn);
        offset += symInBytes;

        const symOut = new Uint16Array(sab, offset, n);
        symOut.set(this.symOut);
        offset += symOutBytes;

        const moreTransitions = new Uint8Array(sab, offset, n);
        moreTransitions.set(this.moreTransitions);
        offset += moreBytes;

        let maskMeta: Uint8Array | undefined;
        if (precompute) {
            maskMeta = new Uint8Array(sab, offset, n);
            maskMeta.set(this.maskMeta);
        }

        return {
            symbolToString: this.symbolToString,
            firstNormalChar: this.firstNormalChar,
            firstMultiChar: this.firstMultiChar,
            flagDiacriticFeatureCount: this.flagDiacriticFeatureCount,
            symbolToDiacritic: this.symbolToDiacritic,
            stringToSymbol: this.stringToSymbol,
            symIn,
            symOut,
            targetState,
            moreTransitions,
            overflowCounts: this.overflowCounts,
            isSorted: this.isSorted,
            maskLo,
            maskHi,
            maskMeta,
        };
    }

    hasCharCode(cp: number): boolean {
        if ((cp >>> 0) < BMP_LUT_SIZE) {
            return this.bmpToSymbol[cp] !== 0;
        }
        return this.stringToSymbol.has(cp);
    }

    /**
     * Lazily computes the 64-bit sound first-symbol lookahead mask for state `s`
     * across epsilon and flag-diacritic closures. Bit 0 of maskLo indicates
     * FINAL reachability; bits 1..63 indicate reachable normal input symbols.
     */
    private computeLookaheadMask(s: number): void {
        const meta = this.maskMeta[s]!;
        if (meta >= 2) return;
        if (meta === 1) {
            // Epsilon/flag cycle: conservatively allow all symbols and FINAL
            this.maskLo[s] = 0xffffffff;
            this.maskHi[s] = 0xffffffff;
            return;
        }
        this.maskMeta[s] = 1;

        const {
            symIn,
            targetState,
            moreTransitions,
            overflowCounts,
            firstNormalChar,
            symToBitLo,
            symToBitHi,
            maskLo,
            maskHi,
            maskMeta,
        } = this;

        let lo = 0;
        let hi = 0;
        const more = moreTransitions[s]!;
        const hasOverflow = more === 255;
        const endCell = hasOverflow ? s + overflowCounts.get(s + 1)! + 1 : s + more;

        for (let c = s; c <= endCell; c++) {
            if (hasOverflow && c === s + 1) continue;
            const si = symIn[c]!;
            if (si === FINAL_SYMBOL) {
                lo |= 1;
            } else if (si >= firstNormalChar) {
                lo |= symToBitLo[si]!;
                hi |= symToBitHi[si]!;
            } else {
                const t = targetState[c]!;
                if (maskMeta[t]! < 2) {
                    this.computeLookaheadMask(t);
                }
                lo |= maskLo[t]!;
                hi |= maskHi[t]!;
            }
        }

        maskLo[s] = lo >>> 0;
        maskHi[s] = hi >>> 0;
        maskMeta[s] = 2;
    }

    prepare(configuration: Configuration, input: string): boolean {
        return this.prepareSlice(configuration, input, 0, configuration.bufferSize, false);
    }

    /**
     * Prepares a substring `input[startOffset..]` up to `maxCodePoints` symbols
     * without allocating a sliced string. When `truncateToMax` is true, stops
     * cleanly at `maxCodePoints` (suitable for prefix matching with `nextPrefix`).
     */
    prepareSlice(
        configuration: Configuration,
        input: string,
        startOffset: number,
        maxCodePoints: number = configuration.bufferSize,
        truncateToMax: boolean = true,
    ): boolean {
        if (configuration.flagDepth !== 0) {
            configuration.currentFlagValues.fill(0);
            configuration.flagDepth = 0;
        }
        configuration.stackDepth = 0;
        configuration.inputDepth = 0;
        configuration.stateIndexStack[0] = 0;
        configuration.currentTransitionStack[0] = 0;
        configuration.inputLength = 0;

        const strLen = input.length;
        const inputSymbolStack = configuration.inputSymbolStack;
        const reqMaskLo = configuration.reqMaskLo;
        const reqMaskHi = configuration.reqMaskHi;
        const bufferSize = configuration.bufferSize;
        const limit =
            maxCodePoints < bufferSize ? maxCodePoints : bufferSize;
        const bmpToSymbol = this.bmpToSymbol;
        const symToBitLo = this.symToBitLo;
        const symToBitHi = this.symToBitHi;
        const unknownSym = this.unknownSymbolOrdinal;
        let allKnown = true;
        let symIdx = 0;
        for (let i = startOffset; i < strLen; i++) {
            if (symIdx >= limit) {
                if (truncateToMax) {
                    break;
                }
                return false;
            }
            let cp = input.charCodeAt(i);
            let sym: number;
            if (cp < BMP_LUT_SIZE) {
                sym = bmpToSymbol[cp]!;
            } else {
                if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < strLen) {
                    const lo = input.charCodeAt(i + 1);
                    if (lo >= 0xdc00 && lo <= 0xdfff) {
                        cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
                        i++;
                    }
                }
                sym = this.stringToSymbol.get(cp) ?? 0;
            }
            if (sym === 0) {
                inputSymbolStack[symIdx] = unknownSym;
                reqMaskLo[symIdx] = 0;
                reqMaskHi[symIdx] = 0;
                allKnown = false;
            } else {
                inputSymbolStack[symIdx] = sym;
                reqMaskLo[symIdx] = symToBitLo[sym]!;
                reqMaskHi[symIdx] = symToBitHi[sym]!;
            }
            symIdx++;
        }
        reqMaskLo[symIdx] = 1; // FINAL bit
        reqMaskHi[symIdx] = 0;
        configuration.inputLength = symIdx;
        return allKnown;
    }

    stepToFinal(configuration: Configuration, allowPrefix: boolean = false): boolean {
        const {
            stateIndexStack,
            currentTransitionStack,
            inputSymbolStack,
            outputSymbolStack,
            reqMaskLo,
            reqMaskHi,
            currentFlagValues,
            updatedFlagFeature,
            updatedFlagValue,
            bufferSize,
            inputLength,
        } = configuration;
        const {
            symIn,
            symOut,
            targetState,
            moreTransitions,
            overflowCounts,
            firstNormalChar,
            flagDiacriticFeatureCount,
            flagOp,
            flagFeature,
            flagValue,
            isSorted,
            maskLo,
            maskHi,
            maskMeta,
        } = this;

        let stackDepth = configuration.stackDepth;
        let inputDepth = configuration.inputDepth;
        let flagDepth = configuration.flagDepth;
        const maxStackBeforeDown = bufferSize - 2;
        const allowPrefixBit = allowPrefix ? 1 : 0;

        let loopCounter = 0;
        while (loopCounter < MAX_LOOP_COUNT) {
            const stateHead = stateIndexStack[stackDepth]!;
            let currentTransition = currentTransitionStack[stackDepth]!;
            const more = moreTransitions[stateHead]!;
            let endCell: number;
            let hasOverflow: boolean;
            if (more === 255) {
                endCell = stateHead + overflowCounts.get(stateHead + 1)! + 1;
                hasOverflow = true;
            } else {
                endCell = stateHead + more;
                hasOverflow = false;
            }

            let steppedDown = false;
            while (currentTransition <= endCell) {
                if (hasOverflow && currentTransition === stateHead + 1) {
                    currentTransition++;
                    if (currentTransition > endCell) break;
                }
                const inSym = symIn[currentTransition]!;

                if (inSym === FINAL_SYMBOL) {
                    if (inputDepth === inputLength || allowPrefix) {
                        currentTransitionStack[stackDepth] = currentTransition + 1;
                        configuration.stackDepth = stackDepth;
                        configuration.inputDepth = inputDepth;
                        configuration.flagDepth = flagDepth;
                        return true;
                    }
                    currentTransition++;
                    continue;
                }

                if (inSym >= firstNormalChar) {
                    if (inputDepth >= inputLength) {
                        if (isSorted) break;
                        currentTransition++;
                        continue;
                    }
                    const targetSym = inputSymbolStack[inputDepth]!;
                    if (inSym !== targetSym) {
                        if (isSorted) {
                            if (inSym > targetSym) {
                                break;
                            }
                            let lo =
                                hasOverflow && currentTransition === stateHead
                                    ? stateHead + 2
                                    : currentTransition + 1;
                            if (lo > endCell) {
                                break;
                            }
                            let hi = endCell;
                            while (lo < hi) {
                                const mid = (lo + hi) >>> 1;
                                if (symIn[mid]! < targetSym) {
                                    lo = mid + 1;
                                } else {
                                    hi = mid;
                                }
                            }
                            if (symIn[lo]! !== targetSym) {
                                break;
                            }
                            currentTransition = lo;
                        } else {
                            currentTransition++;
                            continue;
                        }
                    }

                    // Check 1-symbol lookahead mask before descending
                    const target = targetState[currentTransition]!;
                    const nextInputDepth = inputDepth + 1;
                    if (maskMeta[target]! < 2) {
                        this.computeLookaheadMask(target);
                    }
                    if (
                        ((maskLo[target]! & (reqMaskLo[nextInputDepth]! | allowPrefixBit)) |
                            (maskHi[target]! & reqMaskHi[nextInputDepth]!)) ===
                        0
                    ) {
                        currentTransition++;
                        continue;
                    }

                    if (stackDepth >= maxStackBeforeDown) {
                        configuration.stackDepth = stackDepth;
                        configuration.inputDepth = inputDepth;
                        configuration.flagDepth = flagDepth;
                        return false;
                    }
                    const outSym = symOut[currentTransition]!;
                    outputSymbolStack[stackDepth] = outSym >= firstNormalChar ? outSym : 0;
                    currentTransitionStack[stackDepth] = currentTransition;
                    stackDepth++;
                    stateIndexStack[stackDepth] = target;
                    currentTransitionStack[stackDepth] = target;
                    inputDepth = nextInputDepth;
                    steppedDown = true;
                    break;
                }

                // inSym < firstNormalChar: epsilon (0) or flag diacritic (1 .. firstNormalChar - 1)
                // Check target lookahead mask BEFORE flag diacritic evaluation
                const target = targetState[currentTransition]!;
                if (maskMeta[target]! < 2) {
                    this.computeLookaheadMask(target);
                }
                if (
                    ((maskLo[target]! & (reqMaskLo[inputDepth]! | allowPrefixBit)) |
                        (maskHi[target]! & reqMaskHi[inputDepth]!)) ===
                    0
                ) {
                    currentTransition++;
                    continue;
                }

                if (inSym !== 0 && flagDiacriticFeatureCount !== 0) {
                    const feature = flagFeature[inSym]!;
                    const currentValue = currentFlagValues[feature]!;
                    const fVal = flagValue[inSym]!;
                    let update = false;
                    let newValue = fVal;
                    let ok = true;

                    switch (flagOp[inSym]!) {
                        case FlagOperation.P:
                            update = true;
                            break;
                        case FlagOperation.C:
                            newValue = FLAG_VALUE_NEUTRAL;
                            update = true;
                            break;
                        case FlagOperation.U:
                            if (currentValue !== 0) {
                                if (currentValue !== fVal) ok = false;
                            } else {
                                update = true;
                            }
                            break;
                        case FlagOperation.R:
                            if (
                                (fVal === FLAG_VALUE_ANY &&
                                    currentValue === FLAG_VALUE_NEUTRAL) ||
                                (fVal !== FLAG_VALUE_ANY && currentValue !== fVal)
                            ) {
                                ok = false;
                            }
                            break;
                        case FlagOperation.D:
                            if (
                                (fVal === FLAG_VALUE_ANY &&
                                    currentValue !== FLAG_VALUE_NEUTRAL) ||
                                currentValue === fVal
                            ) {
                                ok = false;
                            }
                            break;
                        default:
                            ok = false;
                            break;
                    }

                    if (!ok || flagDepth >= bufferSize) {
                        currentTransition++;
                        continue;
                    }
                    updatedFlagFeature[flagDepth] = feature;
                    updatedFlagValue[flagDepth] = currentValue;
                    if (update) {
                        currentFlagValues[feature] = newValue;
                    }
                    flagDepth++;
                }

                if (stackDepth >= maxStackBeforeDown) {
                    configuration.stackDepth = stackDepth;
                    configuration.inputDepth = inputDepth;
                    configuration.flagDepth = flagDepth;
                    return false;
                }
                const outSym = symOut[currentTransition]!;
                outputSymbolStack[stackDepth] = outSym >= firstNormalChar ? outSym : 0;
                currentTransitionStack[stackDepth] = currentTransition;
                stackDepth++;
                stateIndexStack[stackDepth] = target;
                currentTransitionStack[stackDepth] = target;
                steppedDown = true;
                break;
            }

            if (!steppedDown) {
                if (stackDepth === 0) {
                    configuration.stackDepth = 0;
                    configuration.inputDepth = inputDepth;
                    configuration.flagDepth = flagDepth;
                    return false;
                }
                stackDepth--;
                const prevTrans = currentTransitionStack[stackDepth]!;
                const previousInputSymbol = symIn[prevTrans]!;
                if (previousInputSymbol >= firstNormalChar) {
                    inputDepth--;
                } else if (flagDiacriticFeatureCount !== 0 && previousInputSymbol !== 0) {
                    flagDepth--;
                    currentFlagValues[updatedFlagFeature[flagDepth]!] =
                        updatedFlagValue[flagDepth]!;
                }
                currentTransitionStack[stackDepth] = prevTrans + 1;
            }
            loopCounter++;
        }

        configuration.stackDepth = stackDepth;
        configuration.inputDepth = inputDepth;
        configuration.flagDepth = flagDepth;
        return false;
    }

    buildOutput(configuration: Configuration, maxOutputLen: number = 2000): string | null {
        const stackDepth = configuration.stackDepth;
        const outputSymbolStack = configuration.outputSymbolStack;
        const { symbolToString, symbolStringLength } = this;
        let outLen = 0;
        let out = "";
        for (let i = 0; i < stackDepth; i++) {
            const outSymIndex = outputSymbolStack[i]!;
            if (outSymIndex !== 0) {
                const symLen = symbolStringLength[outSymIndex]!;
                if (outLen + symLen + 1 >= maxOutputLen) {
                    return null;
                }
                out += symbolToString[outSymIndex]!;
                outLen += symLen;
            }
        }
        return out;
    }

    next(configuration: Configuration, maxOutputLen: number = 2000): string | null {
        if (!this.stepToFinal(configuration, false)) {
            return null;
        }
        return this.buildOutput(configuration, maxOutputLen);
    }

    nextPrefix(
        configuration: Configuration,
        maxOutputLen: number = 2000,
        allowPrefix: boolean = true,
    ): { output: string; prefixLength: number } | null {
        if (!this.stepToFinal(configuration, allowPrefix)) {
            return null;
        }
        const output = this.buildOutput(configuration, maxOutputLen);
        if (output === null) {
            return null;
        }
        return { output, prefixLength: configuration.inputDepth };
    }
}
