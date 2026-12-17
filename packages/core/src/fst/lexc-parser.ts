/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Clean-room LEXC parser and lexicon-trie FST builder.
 */

import { type CsrFst, FstBuilder } from "./csr-fst.ts";

export interface LexcEntry {
    readonly upper: readonly number[];
    readonly lower: readonly number[];
    readonly continuation: string;
}

export interface LexcGrammar {
    readonly symbols: readonly string[];
    readonly multicharSymbols: readonly string[];
    readonly lexicons: ReadonlyMap<string, readonly LexcEntry[]>;
}

interface MultiCharBucket {
    readonly text: string;
    readonly id: number;
}

function stripLexcComment(line: string): string {
    for (let i = 0; i < line.length; i++) {
        const c = line.charCodeAt(i);
        if (c === 0x25 /* '%' */) {
            i++;
            continue;
        }
        if (c === 0x21 /* '!' */) {
            return line.slice(0, i);
        }
    }
    return line;
}

function findUnescapedChar(str: string, targetCode: number): number {
    for (let i = 0; i < str.length; i++) {
        const c = str.charCodeAt(i);
        if (c === 0x25 /* '%' */) {
            i++;
            continue;
        }
        if (c === targetCode) {
            return i;
        }
    }
    return -1;
}

function splitEntryAndContinuation(body: string): {
    data: string;
    continuation: string;
} {
    // Continuation is the last whitespace-separated token before ';'
    let end = body.length;
    while (end > 0 && body.charCodeAt(end - 1) <= 0x20) {
        end--;
    }
    let contStart = end;
    while (contStart > 0) {
        const prev = body.charCodeAt(contStart - 1);
        if (prev <= 0x20) {
            // Check whether this whitespace is escaped by an odd number of '%'
            let esc = 0;
            let k = contStart - 2;
            while (k >= 0 && body.charCodeAt(k) === 0x25) {
                esc++;
                k--;
            }
            if ((esc & 1) === 0) {
                break;
            }
        }
        contStart--;
    }
    const continuation = body.slice(contStart, end);
    const data = body.slice(0, contStart).trim();
    return { data, continuation };
}

const LEXC_BMP_CACHE_SIZE = 0x0530;

function tokenizeLexcSide(
    raw: string,
    multiByFirstChar: Map<number, MultiCharBucket[]>,
    hasMultiFirstBmp: Uint8Array,
    charCodeToSym: Int32Array,
    internSymbol: (sym: string) => number,
): number[] {
    const out: number[] = [];
    const len = raw.length;
    let i = 0;

    while (i < len) {
        const c = raw.charCodeAt(i);
        // Ignore unescaped whitespace inside upper/lower specification
        if (c <= 0x20) {
            i++;
            continue;
        }
        // Escape '%'
        if (c === 0x25 /* '%' */) {
            if (i + 1 < len) {
                const cNext = raw.charCodeAt(i + 1);
                if (cNext < LEXC_BMP_CACHE_SIZE) {
                    let id = charCodeToSym[cNext]!;
                    if (id === -1) {
                        id = internSymbol(String.fromCharCode(cNext));
                        charCodeToSym[cNext] = id;
                    }
                    out.push(id);
                    i += 2;
                } else {
                    const cp = raw.codePointAt(i + 1)!;
                    const ch = String.fromCodePoint(cp);
                    out.push(internSymbol(ch));
                    i += 1 + ch.length;
                }
            } else {
                i++;
            }
            continue;
        }

        // Longest match against declared Multichar_Symbols (O(1) BMP presence guard)
        if (c >= LEXC_BMP_CACHE_SIZE || hasMultiFirstBmp[c] === 1) {
            const bucket = multiByFirstChar.get(c);
            if (bucket !== undefined) {
                let matched = false;
                for (let b = 0; b < bucket.length; b++) {
                    const candidate = bucket[b]!;
                    if (raw.startsWith(candidate.text, i)) {
                        out.push(candidate.id);
                        i += candidate.text.length;
                        matched = true;
                        break;
                    }
                }
                if (matched) {
                    continue;
                }
            }
        }

        // Unescaped '0' represents epsilon
        if (c === 0x30 /* '0' */) {
            i++;
            continue;
        }

        // Single Unicode code point (fast BMP cache avoids String allocation + Map lookup)
        if (c < LEXC_BMP_CACHE_SIZE) {
            let id = charCodeToSym[c]!;
            if (id === -1) {
                id = internSymbol(String.fromCharCode(c));
                charCodeToSym[c] = id;
            }
            out.push(id);
            i++;
        } else {
            const cp = raw.codePointAt(i)!;
            const ch = String.fromCodePoint(cp);
            out.push(internSymbol(ch));
            i += ch.length;
        }
    }

    return out;
}

export function parseLexc(source: string): LexcGrammar {
    const symbols: string[] = [""];
    const symbolMap = new Map<string, number>([["", 0]]);
    const charCodeToSym = new Int32Array(LEXC_BMP_CACHE_SIZE).fill(-1);
    const hasMultiFirstBmp = new Uint8Array(LEXC_BMP_CACHE_SIZE);
    const multicharSymbols: string[] = [];
    const multiByFirstChar = new Map<number, MultiCharBucket[]>();
    let multiSorted = false;

    const internSymbol = (sym: string): number => {
        let id = symbolMap.get(sym);
        if (id === undefined) {
            id = symbols.length;
            symbols.push(sym);
            symbolMap.set(sym, id);
        }
        return id;
    };

    const lexicons = new Map<string, LexcEntry[]>();
    let mode: "init" | "multichar" | "lexicon" = "init";
    let currentEntries: LexcEntry[] | null = null;

    const lines = source.split(/\r?\n/);
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
        const stripped = stripLexcComment(lines[lineIdx]!).trim();
        if (stripped.length === 0) continue;

        if (stripped === "Multichar_Symbols") {
            mode = "multichar";
            multiSorted = false;
            continue;
        }

        if (
            stripped.length >= 8 &&
            (stripped.startsWith("LEXICON ") ||
                stripped.startsWith("LEXICON\t") ||
                /^LEXICON\s+/i.test(stripped))
        ) {
            if (!multiSorted) {
                for (const bucket of multiByFirstChar.values()) {
                    bucket.sort((a, b) => b.text.length - a.text.length);
                }
                multiSorted = true;
            }
            const name = stripped.slice(7).trim();
            let list = lexicons.get(name);
            if (list === undefined) {
                list = [];
                lexicons.set(name, list);
            }
            currentEntries = list;
            mode = "lexicon";
            continue;
        }

        if (mode === "multichar") {
            for (const tok of stripped.split(/\s+/)) {
                if (tok.length === 0) continue;
                const unescaped = tok.includes("%")
                    ? tok.replace(/%(.)/g, "$1")
                    : tok;
                const id = internSymbol(unescaped);
                multicharSymbols.push(unescaped);
                const firstCode = unescaped.charCodeAt(0);
                if (firstCode < LEXC_BMP_CACHE_SIZE) {
                    hasMultiFirstBmp[firstCode] = 1;
                }
                let bucket = multiByFirstChar.get(firstCode);
                if (bucket === undefined) {
                    bucket = [];
                    multiByFirstChar.set(firstCode, bucket);
                }
                bucket.push({ text: unescaped, id });
            }
            continue;
        }

        if (mode === "lexicon" && currentEntries !== null) {
            const semiIdx = findUnescapedChar(stripped, 0x3b /* ';' */);
            if (semiIdx === -1) {
                continue;
            }
            const body = stripped.slice(0, semiIdx).trim();
            if (body.length === 0) continue;

            const { data, continuation } = splitEntryAndContinuation(body);
            if (continuation.length === 0) continue;

            if (data.length === 0) {
                currentEntries.push({
                    upper: [],
                    lower: [],
                    continuation,
                });
            } else {
                const colonIdx = findUnescapedChar(data, 0x3a /* ':' */);
                if (colonIdx === -1) {
                    const syms = tokenizeLexcSide(
                        data,
                        multiByFirstChar,
                        hasMultiFirstBmp,
                        charCodeToSym,
                        internSymbol,
                    );
                    currentEntries.push({
                        upper: syms,
                        lower: syms,
                        continuation,
                    });
                } else {
                    const upper = tokenizeLexcSide(
                        data.slice(0, colonIdx),
                        multiByFirstChar,
                        hasMultiFirstBmp,
                        charCodeToSym,
                        internSymbol,
                    );
                    const lower = tokenizeLexcSide(
                        data.slice(colonIdx + 1),
                        multiByFirstChar,
                        hasMultiFirstBmp,
                        charCodeToSym,
                        internSymbol,
                    );
                    currentEntries.push({ upper, lower, continuation });
                }
            }
        }
    }

    return { symbols, multicharSymbols, lexicons };
}

export interface BuildLexcFstOptions {
    /**
     * When true, swaps upper and lower tapes so the lower (surface) tape becomes symIn
     * and the upper (analysis) tape becomes symOut. Used for morphological transducers.
     */
    invert?: boolean;
    /**
     * When true, strips flag diacritics (`@...@`) from the output (`symOut`) tape,
     * since UnweightedTransducer ignores output symbols below firstNormalChar.
     */
    stripOutputFlags?: boolean;
}

export function buildLexcFst(
    grammar: LexcGrammar,
    options: BuildLexcFstOptions = {},
): CsrFst {
    const invert = options.invert ?? false;
    const stripOutputFlags = options.stripOutputFlags ?? false;
    const { lexicons, symbols } = grammar;

    // 1. Lexicon-level reachability from "Root"
    const reachable = new Set<string>();
    const queue: string[] = [];
    if (lexicons.has("Root")) {
        reachable.add("Root");
        queue.push("Root");
    }
    for (let qi = 0; qi < queue.length; qi++) {
        const name = queue[qi]!;
        const entries = lexicons.get(name);
        if (!entries) continue;
        for (let i = 0; i < entries.length; i++) {
            const cont = entries[i]!.continuation;
            if (cont !== "#" && !reachable.has(cont) && lexicons.has(cont)) {
                reachable.add(cont);
                queue.push(cont);
            }
        }
    }

    // 2. Lexicon-level co-accessibility (can reach "#")
    const reverseAdj = new Map<string, string[]>();
    const coaccessible = new Set<string>();
    const coQueue: string[] = [];
    for (const name of reachable) {
        const entries = lexicons.get(name)!;
        for (let i = 0; i < entries.length; i++) {
            const cont = entries[i]!.continuation;
            if (cont === "#") {
                if (!coaccessible.has(name)) {
                    coaccessible.add(name);
                    coQueue.push(name);
                }
            } else if (reachable.has(cont)) {
                let preds = reverseAdj.get(cont);
                if (preds === undefined) {
                    preds = [];
                    reverseAdj.set(cont, preds);
                }
                preds.push(name);
            }
        }
    }
    for (let qi = 0; qi < coQueue.length; qi++) {
        const name = coQueue[qi]!;
        const preds = reverseAdj.get(name);
        if (!preds) continue;
        for (let i = 0; i < preds.length; i++) {
            const p = preds[i]!;
            if (!coaccessible.has(p)) {
                coaccessible.add(p);
                coQueue.push(p);
            }
        }
    }

    // Flag lookup table for optional output-flag stripping
    const isFlagSym = new Uint8Array(symbols.length);
    for (let i = 1; i < symbols.length; i++) {
        if (symbols[i]!.charCodeAt(0) === 0x40 /* '@' */) {
            isFlagSym[i] = 1;
        }
    }

    // 3. Allocate one state per live lexicon + 1 final state for "#"
    const builder = new FstBuilder(symbols, Math.max(4096, coaccessible.size * 4), 65536);
    const lexState = new Map<string, number>();

    const rootState = builder.addState(false);
    builder.startState = rootState;
    if (coaccessible.has("Root")) {
        lexState.set("Root", rootState);
    }
    const finalState = builder.addState(true);
    lexState.set("#", finalState);

    for (const name of coaccessible) {
        if (name !== "Root") {
            lexState.set(name, builder.addState(false));
        }
    }

    // 4. Expand each live lexicon using a local prefix trie over (symIn, symOut) pairs
    // so large lexicons (e.g. Joukahainen_n) share all common prefixes immediately.
    for (const name of coaccessible) {
        const startS = lexState.get(name)!;
        const entries = lexicons.get(name)!;
        // trieChildren maps internal state -> Map<pairKey, nextInternalState>
        const trieChildren = new Map<number, Map<number, number>>();
        // Track direct arcs to continuation states to avoid duplicate identical arcs
        const directArcs = new Map<number, Set<number>>();

        for (let ei = 0; ei < entries.length; ei++) {
            const entry = entries[ei]!;
            const targetS = lexState.get(entry.continuation);
            if (targetS === undefined) continue;

            let inSeq = invert ? entry.lower : entry.upper;
            let outSeq = invert ? entry.upper : entry.lower;

            if (stripOutputFlags && outSeq.length > 0) {
                let hasFlag = false;
                for (let k = 0; k < outSeq.length; k++) {
                    if (isFlagSym[outSeq[k]!] === 1) {
                        hasFlag = true;
                        break;
                    }
                }
                if (hasFlag) {
                    const filtered: number[] = [];
                    for (let k = 0; k < outSeq.length; k++) {
                        const s = outSeq[k]!;
                        if (isFlagSym[s] === 0) {
                            filtered.push(s);
                        }
                    }
                    outSeq = filtered;
                }
            }

            const len = Math.max(inSeq.length, outSeq.length);
            if (len === 0) {
                let seen = directArcs.get(startS);
                if (seen === undefined) {
                    seen = new Set<number>();
                    directArcs.set(startS, seen);
                }
                if (!seen.has(targetS)) {
                    seen.add(targetS);
                    builder.addArc(startS, 0, 0, targetS);
                }
                continue;
            }

            let cur = startS;
            for (let i = 0; i < len - 1; i++) {
                const symIn = i < inSeq.length ? inSeq[i]! : 0;
                const symOut = i < outSeq.length ? outSeq[i]! : 0;
                const pairKey = symIn * 65536 + symOut;

                let childMap = trieChildren.get(cur);
                if (childMap === undefined) {
                    childMap = new Map<number, number>();
                    trieChildren.set(cur, childMap);
                }
                let nextS = childMap.get(pairKey);
                if (nextS === undefined) {
                    nextS = builder.addState(false);
                    builder.addArc(cur, symIn, symOut, nextS);
                    childMap.set(pairKey, nextS);
                }
                cur = nextS;
            }

            const lastIn = len - 1 < inSeq.length ? inSeq[len - 1]! : 0;
            const lastOut = len - 1 < outSeq.length ? outSeq[len - 1]! : 0;
            builder.addArc(cur, lastIn, lastOut, targetS);
        }
    }

    return builder.buildCsr();
}
