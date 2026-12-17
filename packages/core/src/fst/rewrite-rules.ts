/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Clean-room local rewrite-rule composer for Voikko Finnish phonological triggers:
 *   ItoE:        i [[IE]] -> e
 *   Lengthening: <v> [[L]] -> <v> <v>        (v in a, ä, e, i, o, ö, u, y)
 *   HV:          <v> [[HV]] -> <v> h <v2>    (á->áha, é->éhe, others v->vhv)
 * with flag-is-epsilon ON (epsilons and @...@ flags transparent to rule context).
 */

import { type CsrFst, FstBuilder } from "./csr-fst.ts";

const LENGTHENING_VOWELS = new Set(["a", "ä", "e", "i", "o", "ö", "u", "y"]);

const HV_VOWELS: ReadonlyMap<string, string> = new Map([
    ["a", "a"],
    ["á", "a"],
    ["e", "e"],
    ["i", "i"],
    ["ä", "ä"],
    ["é", "e"],
    ["y", "y"],
    ["u", "u"],
    ["ö", "ö"],
    ["o", "o"],
]);

/**
 * Composes the three Voikko rewrite rules (`ItoE .o. Lengthening .o. HV`) onto
 * the specified tape ("in" or "out") of `fst`, treating epsilons and flag
 * diacritics (`@...@`) as transparent (`flag-is-epsilon ON`).
 *
 * Uses a backward reachability filter (`canSeeTrigger`) so only states that can
 * reach a `[[IE]]`, `[[L]]`, or `[[HV]]` trigger through zero or more transparent
 * transitions carry a buffered vowel state.
 */
export function applyVoikkoRewriteRules(
    fst: CsrFst,
    tape: "in" | "out",
): CsrFst {
    const { symbols, stateCount, stateOffset, arcIn, arcOut, arcTarget, isFinal } = fst;

    const ieSym = symbols.indexOf("[[IE]]");
    const lSym = symbols.indexOf("[[L]]");
    const hvSym = symbols.indexOf("[[HV]]");

    // Fast path: none of the triggers exist in the symbol table
    if (ieSym === -1 && lSym === -1 && hvSym === -1) {
        return fst;
    }

    const tapeArc = tape === "in" ? arcIn : arcOut;
    const otherArc = tape === "in" ? arcOut : arcIn;

    // Classify symbols
    const isTransparent = new Uint8Array(symbols.length);
    isTransparent[0] = 1; // epsilon
    for (let i = 1; i < symbols.length; i++) {
        if (symbols[i]!.charCodeAt(0) === 0x40 /* '@' */) {
            isTransparent[i] = 1;
        }
    }

    // 1. Compute canSeeTrigger[s] via backward BFS over transparent edges
    // First find states with an immediate trigger transition, and build reverse transparent adj
    const canSeeTrigger = new Uint8Array(stateCount);
    const bfsQueue: number[] = [];

    // Count reverse transparent edges per target state
    const revCount = new Int32Array(stateCount + 1);
    let anyTriggerArc = false;
    for (let s = 0; s < stateCount; s++) {
        const start = stateOffset[s]!;
        const end = stateOffset[s + 1]!;
        for (let e = start; e < end; e++) {
            const sym = tapeArc[e]!;
            if (sym === ieSym || sym === lSym || sym === hvSym) {
                anyTriggerArc = true;
                if (canSeeTrigger[s] === 0) {
                    canSeeTrigger[s] = 1;
                    bfsQueue.push(s);
                }
            } else if (isTransparent[sym] === 1) {
                revCount[arcTarget[e]! + 1]!++;
            }
        }
    }

    if (!anyTriggerArc) {
        return fst;
    }

    for (let s = 1; s <= stateCount; s++) {
        revCount[s] = revCount[s]! + revCount[s - 1]!;
    }
    const revCursor = revCount.slice();
    const revPreds = new Int32Array(revCount[stateCount]!);
    for (let s = 0; s < stateCount; s++) {
        const start = stateOffset[s]!;
        const end = stateOffset[s + 1]!;
        for (let e = start; e < end; e++) {
            if (isTransparent[tapeArc[e]!] === 1) {
                const t = arcTarget[e]!;
                revPreds[revCursor[t]!] = s;
                revCursor[t] = revCursor[t]! + 1;
            }
        }
    }

    for (let qi = 0; qi < bfsQueue.length; qi++) {
        const q = bfsQueue[qi]!;
        const rStart = revCount[q]!;
        const rEnd = revCount[q + 1]!;
        for (let i = rStart; i < rEnd; i++) {
            const pred = revPreds[i]!;
            if (canSeeTrigger[pred] === 0) {
                canSeeTrigger[pred] = 1;
                bfsQueue.push(pred);
            }
        }
    }

    // 2. Prepare symbol tables for the 10 vowels + 'e' + 'h'
    const builder = new FstBuilder(symbols, stateCount + 1024, arcIn.length + 2048);
    const symE = builder.internSymbol("e");
    const symH = builder.internSymbol("h");
    const symI = builder.internSymbol("i");

    // Map symbol ID -> vowel slot 1..10 (0 = not a trigger vowel)
    const symToVowelSlot = new Uint8Array(builder.symbols.length);
    const vowelSlotToSym: number[] = [0]; // index 0 unused (NONE)
    const vowelSlotCanLengthen: boolean[] = [false];
    const vowelSlotHvSecondSym: number[] = [0];

    let slotE = 0;
    let slotI = 0;

    for (const [vStr, v2Str] of HV_VOWELS) {
        const vSym = builder.internSymbol(vStr);
        const v2Sym = builder.internSymbol(v2Str);
        const slot = vowelSlotToSym.length;
        vowelSlotToSym.push(vSym);
        vowelSlotCanLengthen.push(LENGTHENING_VOWELS.has(vStr));
        vowelSlotHvSecondSym.push(v2Sym);
        if (vSym < symToVowelSlot.length) {
            symToVowelSlot[vSym] = slot;
        }
        if (vStr === "e") slotE = slot;
        if (vStr === "i") slotI = slot;
    }

    // Re-sync symToVowelSlot in case internSymbol grew builder.symbols
    const vowelSlotOf = new Uint8Array(builder.symbols.length);
    for (let slot = 1; slot < vowelSlotToSym.length; slot++) {
        vowelSlotOf[vowelSlotToSym[slot]!] = slot;
    }

    const emitArc = (from: number, tapeSym: number, otherSym: number, to: number): void => {
        if (tape === "in") {
            builder.addArc(from, tapeSym, otherSym, to);
        } else {
            builder.addArc(from, otherSym, tapeSym, to);
        }
    };

    // 3. BFS over reachable (origState, pendingVowelSlot) pairs using O(1) flat tables:
    //    - slot === 0 -> origToNew0[origS]
    //    - slot 1..10 -> trigToNew[trigIndex[origS] * 10 + (slot - 1)] (only for canSeeTrigger states)
    const origToNew0 = new Int32Array(stateCount).fill(-1);
    const trigIndex = new Int32Array(stateCount).fill(-1);
    let trigStateCount = 0;
    for (let s = 0; s < stateCount; s++) {
        if (canSeeTrigger[s] === 1) {
            trigIndex[s] = trigStateCount++;
        }
    }
    const trigToNew = new Int32Array(trigStateCount * 10).fill(-1);

    let workCap = Math.max(1024, stateCount + trigStateCount * 2);
    let workOrig = new Int32Array(workCap);
    let workSlot = new Uint8Array(workCap);
    let workNew = new Int32Array(workCap);
    let workLen = 0;

    const getOrCreateState = (origS: number, slot: number): number => {
        let ns: number;
        if (slot === 0) {
            ns = origToNew0[origS]!;
            if (ns !== -1) return ns;
            ns = builder.addState(isFinal[origS] === 1);
            origToNew0[origS] = ns;
        } else {
            const tOff = trigIndex[origS]! * 10 + (slot - 1);
            ns = trigToNew[tOff]!;
            if (ns !== -1) return ns;
            ns = builder.addState(false);
            trigToNew[tOff] = ns;
        }
        if (workLen === workCap) {
            const nextCap = workCap * 2;
            const nOrig = new Int32Array(nextCap);
            nOrig.set(workOrig);
            workOrig = nOrig;
            const nSlot = new Uint8Array(nextCap);
            nSlot.set(workSlot);
            workSlot = nSlot;
            const nNew = new Int32Array(nextCap);
            nNew.set(workNew);
            workNew = nNew;
            workCap = nextCap;
        }
        workOrig[workLen] = origS;
        workSlot[workLen] = slot;
        workNew[workLen] = ns;
        workLen++;
        return ns;
    };

    let flushFinalSink = -1;
    const getFlushFinalSink = (): number => {
        if (flushFinalSink === -1) {
            flushFinalSink = builder.addState(true);
        }
        return flushFinalSink;
    };

    builder.startState = getOrCreateState(fst.startState, 0);

    for (let wi = 0; wi < workLen; wi++) {
        const s = workOrig[wi]!;
        const p = workSlot[wi]!;
        const ns = workNew[wi]!;

        // If original state is final and we still hold a buffered vowel, flush it to final sink
        if (p !== 0 && isFinal[s] === 1) {
            emitArc(ns, vowelSlotToSym[p]!, 0, getFlushFinalSink());
        }

        const start = stateOffset[s]!;
        const end = stateOffset[s + 1]!;
        for (let e = start; e < end; e++) {
            const x = tapeArc[e]!;
            const y = otherArc[e]!;
            const t = arcTarget[e]!;
            const tCanTrigger = canSeeTrigger[t] === 1;

            // Case 1: transparent symbol (epsilon or @flag@)
            if (x < isTransparent.length && isTransparent[x] === 1) {
                if (p === 0 || tCanTrigger) {
                    emitArc(ns, x, y, getOrCreateState(t, p));
                } else {
                    const pSym = vowelSlotToSym[p]!;
                    if (x === 0) {
                        // Combine pending vowel flush with (0, y)
                        emitArc(ns, pSym, y, getOrCreateState(t, 0));
                    } else {
                        const mid = builder.addState(false);
                        emitArc(ns, pSym, 0, mid);
                        emitArc(mid, x, y, getOrCreateState(t, 0));
                    }
                }
                continue;
            }

            // Case 2: [[IE]] trigger (i [[IE]] -> e)
            if (x === ieSym) {
                if (p === slotI) {
                    if (tCanTrigger) {
                        emitArc(ns, 0, y, getOrCreateState(t, slotE));
                    } else {
                        emitArc(ns, symE, y, getOrCreateState(t, 0));
                    }
                } else if (p === 0) {
                    emitArc(ns, x, y, getOrCreateState(t, 0));
                } else {
                    const mid = builder.addState(false);
                    emitArc(ns, vowelSlotToSym[p]!, y, mid);
                    emitArc(mid, x, 0, getOrCreateState(t, 0));
                }
                continue;
            }

            // Case 3: [[L]] trigger (v [[L]] -> v v)
            if (x === lSym) {
                if (p !== 0 && vowelSlotCanLengthen[p]) {
                    const vSym = vowelSlotToSym[p]!;
                    if (tCanTrigger) {
                        emitArc(ns, vSym, y, getOrCreateState(t, p));
                    } else {
                        const mid = builder.addState(false);
                        emitArc(ns, vSym, y, mid);
                        emitArc(mid, vSym, 0, getOrCreateState(t, 0));
                    }
                } else if (p === 0) {
                    emitArc(ns, x, y, getOrCreateState(t, 0));
                } else {
                    const mid = builder.addState(false);
                    emitArc(ns, vowelSlotToSym[p]!, y, mid);
                    emitArc(mid, x, 0, getOrCreateState(t, 0));
                }
                continue;
            }

            // Case 4: [[HV]] trigger (v1 [[HV]] -> v1 h v2)
            if (x === hvSym) {
                if (p !== 0) {
                    const v1Sym = vowelSlotToSym[p]!;
                    const v2Sym = vowelSlotHvSecondSym[p]!;
                    const mid1 = builder.addState(false);
                    emitArc(ns, v1Sym, y, mid1);
                    if (tCanTrigger) {
                        const v2Slot = vowelSlotOf[v2Sym]!;
                        emitArc(mid1, symH, 0, getOrCreateState(t, v2Slot));
                    } else {
                        const mid2 = builder.addState(false);
                        emitArc(mid1, symH, 0, mid2);
                        emitArc(mid2, v2Sym, 0, getOrCreateState(t, 0));
                    }
                } else {
                    emitArc(ns, x, y, getOrCreateState(t, 0));
                }
                continue;
            }

            // Case 5: x is one of the 10 vowels
            const xSlot = x < vowelSlotOf.length ? vowelSlotOf[x]! : 0;
            if (xSlot !== 0) {
                if (p === 0) {
                    if (tCanTrigger) {
                        emitArc(ns, 0, y, getOrCreateState(t, xSlot));
                    } else {
                        emitArc(ns, x, y, getOrCreateState(t, 0));
                    }
                } else {
                    const pSym = vowelSlotToSym[p]!;
                    if (tCanTrigger) {
                        emitArc(ns, pSym, y, getOrCreateState(t, xSlot));
                    } else {
                        const mid = builder.addState(false);
                        emitArc(ns, pSym, y, mid);
                        emitArc(mid, x, 0, getOrCreateState(t, 0));
                    }
                }
                continue;
            }

            // Case 6: any other non-vowel, non-transparent symbol
            if (p === 0) {
                emitArc(ns, x, y, getOrCreateState(t, 0));
            } else {
                const mid = builder.addState(false);
                emitArc(ns, vowelSlotToSym[p]!, y, mid);
                emitArc(mid, x, 0, getOrCreateState(t, 0));
            }
        }
    }

    // Suppress unused variable warning for symI while keeping table alignment clear
    void symI;

    return builder.buildCsr();
}
