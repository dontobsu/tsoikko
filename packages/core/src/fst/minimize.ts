/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Clean-room FST trimming, epsilon-removal, pair-DFA determinization,
 * Hopcroft/Valmari O(m log n) minimization, and symbol compaction.
 */

import { type CsrFst, FstBuilder } from "./csr-fst.ts";

/**
 * Keeps only states reachable from `startState` and co-accessible from a final state.
 */
export function trimFst(fst: CsrFst): CsrFst {
    const { stateCount, startState, isFinal, stateOffset, arcIn, arcOut, arcTarget } = fst;
    if (stateCount === 0) return fst;

    // 1. Forward reachability from startState
    const reachable = new Uint8Array(stateCount);
    const queue = new Int32Array(stateCount);
    let qHead = 0;
    let qTail = 0;
    reachable[startState] = 1;
    queue[qTail++] = startState;

    while (qHead < qTail) {
        const s = queue[qHead++]!;
        const start = stateOffset[s]!;
        const end = stateOffset[s + 1]!;
        for (let e = start; e < end; e++) {
            const t = arcTarget[e]!;
            if (reachable[t] === 0) {
                reachable[t] = 1;
                queue[qTail++] = t;
            }
        }
    }

    // 2. Build reverse adjacency among reachable states for backward co-accessibility
    const revCount = new Int32Array(stateCount + 1);
    for (let s = 0; s < stateCount; s++) {
        if (reachable[s] === 0) continue;
        const start = stateOffset[s]!;
        const end = stateOffset[s + 1]!;
        for (let e = start; e < end; e++) {
            const t = arcTarget[e]!;
            if (reachable[t] === 1) {
                revCount[t + 1]!++;
            }
        }
    }
    for (let s = 1; s <= stateCount; s++) {
        revCount[s] = revCount[s]! + revCount[s - 1]!;
    }
    const revCursor = revCount.slice();
    const revPreds = new Int32Array(revCount[stateCount]!);
    for (let s = 0; s < stateCount; s++) {
        if (reachable[s] === 0) continue;
        const start = stateOffset[s]!;
        const end = stateOffset[s + 1]!;
        for (let e = start; e < end; e++) {
            const t = arcTarget[e]!;
            if (reachable[t] === 1) {
                revPreds[revCursor[t]!] = s;
                revCursor[t] = revCursor[t]! + 1;
            }
        }
    }

    const coacc = new Uint8Array(stateCount);
    qHead = 0;
    qTail = 0;
    for (let s = 0; s < stateCount; s++) {
        if (reachable[s] === 1 && isFinal[s] === 1) {
            coacc[s] = 1;
            queue[qTail++] = s;
        }
    }
    while (qHead < qTail) {
        const t = queue[qHead++]!;
        const rStart = revCount[t]!;
        const rEnd = revCount[t + 1]!;
        for (let i = rStart; i < rEnd; i++) {
            const p = revPreds[i]!;
            if (coacc[p] === 0) {
                coacc[p] = 1;
                queue[qTail++] = p;
            }
        }
    }

    // Remap surviving states, placing startState at index 0
    const oldToNew = new Int32Array(stateCount).fill(-1);
    let newStateCount = 0;
    if (coacc[startState] === 1) {
        oldToNew[startState] = newStateCount++;
    }
    for (let s = 0; s < stateCount; s++) {
        if (coacc[s] === 1 && oldToNew[s] === -1) {
            oldToNew[s] = newStateCount++;
        }
    }

    if (newStateCount === 0) {
        return {
            symbols: fst.symbols,
            startState: 0,
            stateCount: 0,
            isFinal: new Uint8Array(0),
            stateOffset: new Int32Array(1),
            arcIn: new Uint16Array(0),
            arcOut: new Uint16Array(0),
            arcTarget: new Int32Array(0),
        };
    }

    // Fast path: nothing trimmed and startState is already 0
    if (newStateCount === stateCount && startState === 0) {
        return fst;
    }

    const newOrder = new Int32Array(newStateCount);
    for (let s = 0; s < stateCount; s++) {
        const ns = oldToNew[s]!;
        if (ns !== -1) {
            newOrder[ns] = s;
        }
    }

    const newIsFinal = new Uint8Array(newStateCount);
    const newStateOffset = new Int32Array(newStateCount + 1);
    let totalArcs = 0;
    for (let ns = 0; ns < newStateCount; ns++) {
        const s = newOrder[ns]!;
        newIsFinal[ns] = isFinal[s]!;
        newStateOffset[ns] = totalArcs;
        const start = stateOffset[s]!;
        const end = stateOffset[s + 1]!;
        for (let e = start; e < end; e++) {
            if (oldToNew[arcTarget[e]!] !== -1) {
                totalArcs++;
            }
        }
    }
    newStateOffset[newStateCount] = totalArcs;

    const newIn = new Uint16Array(totalArcs);
    const newOut = new Uint16Array(totalArcs);
    const newTarget = new Int32Array(totalArcs);
    let write = 0;
    for (let ns = 0; ns < newStateCount; ns++) {
        const s = newOrder[ns]!;
        const start = stateOffset[s]!;
        const end = stateOffset[s + 1]!;
        for (let e = start; e < end; e++) {
            const nt = oldToNew[arcTarget[e]!]!;
            if (nt !== -1) {
                newIn[write] = arcIn[e]!;
                newOut[write] = arcOut[e]!;
                newTarget[write] = nt;
                write++;
            }
        }
    }

    return {
        symbols: fst.symbols,
        startState: 0,
        stateCount: newStateCount,
        isFinal: newIsFinal,
        stateOffset: newStateOffset,
        arcIn: newIn,
        arcOut: newOut,
        arcTarget: newTarget,
    };
}

/**
 * Removes all pure epsilon `(0, 0)` transitions via epsilon-closure.
 */
export function removePureEpsilons(fst: CsrFst): CsrFst {
    const { stateCount, startState, isFinal, stateOffset, arcIn, arcOut, arcTarget } = fst;
    if (stateCount === 0) return fst;

    // Check which states have outgoing (0, 0) arcs and which states are targets of non-(0, 0) arcs
    const hasEpsOut = new Uint8Array(stateCount);
    const keepState = new Uint8Array(stateCount);
    keepState[startState] = 1;
    let anyEps = false;

    for (let s = 0; s < stateCount; s++) {
        const start = stateOffset[s]!;
        const end = stateOffset[s + 1]!;
        for (let e = start; e < end; e++) {
            if (arcIn[e] === 0 && arcOut[e] === 0) {
                hasEpsOut[s] = 1;
                anyEps = true;
            } else {
                keepState[arcTarget[e]!] = 1;
            }
        }
    }

    if (!anyEps) {
        return fst;
    }

    // Assign compact IDs to kept states (startState -> 0)
    const oldToNew = new Int32Array(stateCount).fill(-1);
    let keptCount = 0;
    oldToNew[startState] = keptCount++;
    for (let s = 0; s < stateCount; s++) {
        if (keepState[s] === 1 && oldToNew[s] === -1) {
            oldToNew[s] = keptCount++;
        }
    }

    const builder = new FstBuilder(fst.symbols, keptCount, arcIn.length);
    for (let i = 0; i < keptCount; i++) {
        builder.addState(false);
    }
    builder.startState = 0;

    // Reusable BFS stamp array for epsilon-closure
    const visitedStamp = new Int32Array(stateCount);
    let stamp = 0;
    const closureQueue: number[] = [];

    for (let s = 0; s < stateCount; s++) {
        const ns = oldToNew[s]!;
        if (ns === -1) continue;

        if (hasEpsOut[s] === 0) {
            // Fast path: no outgoing (0, 0) arcs
            if (isFinal[s] === 1) {
                builder.setFinal(ns, true);
            }
            const start = stateOffset[s]!;
            const end = stateOffset[s + 1]!;
            for (let e = start; e < end; e++) {
                builder.addArc(ns, arcIn[e]!, arcOut[e]!, oldToNew[arcTarget[e]!]!);
            }
            continue;
        }

        // Compute (0, 0) closure of state s
        stamp++;
        closureQueue.length = 0;
        visitedStamp[s] = stamp;
        closureQueue.push(s);
        let finalReached = isFinal[s] === 1;

        for (let qi = 0; qi < closureQueue.length; qi++) {
            const q = closureQueue[qi]!;
            if (isFinal[q] === 1) {
                finalReached = true;
            }
            const start = stateOffset[q]!;
            const end = stateOffset[q + 1]!;
            for (let e = start; e < end; e++) {
                if (arcIn[e] === 0 && arcOut[e] === 0) {
                    const t = arcTarget[e]!;
                    if (visitedStamp[t] !== stamp) {
                        visitedStamp[t] = stamp;
                        closureQueue.push(t);
                    }
                }
            }
        }

        if (finalReached) {
            builder.setFinal(ns, true);
        }

        // Collect deduplicated non-(0, 0) outgoing arcs from closure
        const seenArcs = new Set<string>();
        for (let qi = 0; qi < closureQueue.length; qi++) {
            const q = closureQueue[qi]!;
            const start = stateOffset[q]!;
            const end = stateOffset[q + 1]!;
            for (let e = start; e < end; e++) {
                const inS = arcIn[e]!;
                const outS = arcOut[e]!;
                if (inS === 0 && outS === 0) continue;
                const nt = oldToNew[arcTarget[e]!]!;
                const key = `${inS}:${outS}:${nt}`;
                if (!seenArcs.has(key)) {
                    seenArcs.add(key);
                    builder.addArc(ns, inS, outS, nt);
                }
            }
        }
    }

    return builder.buildCsr();
}

/**
 * Subset-determinizes an epsilon-free FST over the `(symIn, symOut)` pair alphabet.
 * Uses an O(1) singleton fast-path so pre-shared lexicon tries incur minimal overhead.
 */
export function determinizePairFst(fst: CsrFst): CsrFst {
    const { stateCount, startState, isFinal, stateOffset, arcIn, arcOut, arcTarget } = fst;
    if (stateCount === 0) return fst;

    const builder = new FstBuilder(fst.symbols, stateCount, arcIn.length);

    // Map singleton old state -> new DFA state (-1 if unvisited)
    const singletonToDfa = new Int32Array(stateCount).fill(-1);
    // Map multi-state subset key -> new DFA state
    const subsetToDfa = new Map<string, number>();

    // Worklist stores either a single state number or a sorted Int32Array of >= 2 states
    const workSubsets: Array<number | Int32Array> = [];
    const workDfaIds: number[] = [];

    const getOrCreateSingleton = (s: number): number => {
        let id = singletonToDfa[s]!;
        if (id === -1) {
            id = builder.addState(isFinal[s] === 1);
            singletonToDfa[s] = id;
            workSubsets.push(s);
            workDfaIds.push(id);
        }
        return id;
    };

    const getOrCreateSubset = (states: Int32Array): number => {
        if (states.length === 1) {
            return getOrCreateSingleton(states[0]!);
        }
        let key = String(states[0]!);
        for (let i = 1; i < states.length; i++) {
            key += "," + states[i]!;
        }
        let id = subsetToDfa.get(key);
        if (id === undefined) {
            let finalFlag = false;
            for (let i = 0; i < states.length; i++) {
                if (isFinal[states[i]!] === 1) {
                    finalFlag = true;
                    break;
                }
            }
            id = builder.addState(finalFlag);
            subsetToDfa.set(key, id);
            workSubsets.push(states);
            workDfaIds.push(id);
        }
        return id;
    };

    builder.startState = getOrCreateSingleton(startState);

    // Reusable grouping map for outgoing (symIn, symOut) pairs from a state/subset
    const pairTargets = new Map<number, number | number[]>();

    for (let wi = 0; wi < workSubsets.length; wi++) {
        const subset = workSubsets[wi]!;
        const dfaId = workDfaIds[wi]!;

        if (typeof subset === "number") {
            const start = stateOffset[subset]!;
            const end = stateOffset[subset + 1]!;
            const deg = end - start;
            if (deg === 0) continue;
            if (deg === 1) {
                // Ultra-fast path for linear trie states
                const nt = getOrCreateSingleton(arcTarget[start]!);
                builder.addArc(dfaId, arcIn[start]!, arcOut[start]!, nt);
                continue;
            }

            pairTargets.clear();
            let hasDuplicatePair = false;
            for (let e = start; e < end; e++) {
                const pair = arcIn[e]! * 65536 + arcOut[e]!;
                const t = arcTarget[e]!;
                const existing = pairTargets.get(pair);
                if (existing === undefined) {
                    pairTargets.set(pair, t);
                } else if (typeof existing === "number") {
                    if (existing !== t) {
                        pairTargets.set(pair, [existing, t]);
                        hasDuplicatePair = true;
                    }
                } else {
                    existing.push(t);
                    hasDuplicatePair = true;
                }
            }

            if (!hasDuplicatePair) {
                for (const [pair, target] of pairTargets) {
                    const symIn = Math.floor(pair / 65536);
                    const symOut = pair & 0xffff;
                    builder.addArc(dfaId, symIn, symOut, getOrCreateSingleton(target as number));
                }
            } else {
                for (const [pair, target] of pairTargets) {
                    const symIn = Math.floor(pair / 65536);
                    const symOut = pair & 0xffff;
                    if (typeof target === "number") {
                        builder.addArc(dfaId, symIn, symOut, getOrCreateSingleton(target));
                    } else {
                        target.sort((a, b) => a - b);
                        // Deduplicate sorted targets
                        let uniqueCount = 1;
                        for (let i = 1; i < target.length; i++) {
                            if (target[i] !== target[uniqueCount - 1]) {
                                target[uniqueCount++] = target[i]!;
                            }
                        }
                        const arr = new Int32Array(uniqueCount);
                        for (let i = 0; i < uniqueCount; i++) {
                            arr[i] = target[i]!;
                        }
                        builder.addArc(dfaId, symIn, symOut, getOrCreateSubset(arr));
                    }
                }
            }
        } else {
            // Multi-state subset
            pairTargets.clear();
            for (let si = 0; si < subset.length; si++) {
                const s = subset[si]!;
                const start = stateOffset[s]!;
                const end = stateOffset[s + 1]!;
                for (let e = start; e < end; e++) {
                    const pair = arcIn[e]! * 65536 + arcOut[e]!;
                    const t = arcTarget[e]!;
                    const existing = pairTargets.get(pair);
                    if (existing === undefined) {
                        pairTargets.set(pair, t);
                    } else if (typeof existing === "number") {
                        if (existing !== t) {
                            pairTargets.set(pair, [existing, t]);
                        }
                    } else {
                        existing.push(t);
                    }
                }
            }

            for (const [pair, target] of pairTargets) {
                const symIn = Math.floor(pair / 65536);
                const symOut = pair & 0xffff;
                if (typeof target === "number") {
                    builder.addArc(dfaId, symIn, symOut, getOrCreateSingleton(target));
                } else {
                    target.sort((a, b) => a - b);
                    let uniqueCount = 1;
                    for (let i = 1; i < target.length; i++) {
                        if (target[i] !== target[uniqueCount - 1]) {
                            target[uniqueCount++] = target[i]!;
                        }
                    }
                    const arr = new Int32Array(uniqueCount);
                    for (let i = 0; i < uniqueCount; i++) {
                        arr[i] = target[i]!;
                    }
                    builder.addArc(dfaId, symIn, symOut, getOrCreateSubset(arr));
                }
            }
        }
    }

    return builder.buildCsr();
}

/**
 * Minimizes a trimmed pair-DFA using exact initial label-set partitioning
 * followed by Hopcroft/Valmari O(m log n) partition refinement.
 */
export function minimizePairFst(fst: CsrFst): CsrFst {
    const n = fst.stateCount;
    if (n <= 1) return fst;

    const { startState, isFinal, stateOffset, arcIn, arcOut, arcTarget } = fst;
    const m = arcIn.length;

    // 1. Exact initial partition by (isFinal, sorted set of outgoing pair labels).
    // Two Myhill-Nerode equivalent states in a trimmed DFA MUST share identical
    // finality and identical outgoing label sets.
    const initClass = new Int32Array(n);
    let numBlocks = 0;

    let deadNonFinalBlock = -1;
    let deadFinalBlock = -1;
    const deg1Blocks = new Map<number, number>();
    const multiDegBlocks = new Map<string, number>();
    const scratchLabels: number[] = [];

    for (let s = 0; s < n; s++) {
        const start = stateOffset[s]!;
        const end = stateOffset[s + 1]!;
        const deg = end - start;
        const fin = isFinal[s]!;

        if (deg === 0) {
            if (fin === 1) {
                if (deadFinalBlock === -1) deadFinalBlock = numBlocks++;
                initClass[s] = deadFinalBlock;
            } else {
                if (deadNonFinalBlock === -1) deadNonFinalBlock = numBlocks++;
                initClass[s] = deadNonFinalBlock;
            }
        } else if (deg === 1) {
            const pair = arcIn[start]! * 65536 + arcOut[start]!;
            const key = pair * 2 + fin;
            let b = deg1Blocks.get(key);
            if (b === undefined) {
                b = numBlocks++;
                deg1Blocks.set(key, b);
            }
            initClass[s] = b;
        } else {
            scratchLabels.length = deg;
            for (let i = 0; i < deg; i++) {
                scratchLabels[i] = arcIn[start + i]! * 65536 + arcOut[start + i]!;
            }
            scratchLabels.sort((a, b) => a - b);
            let key = String(fin);
            for (let i = 0; i < deg; i++) {
                key += ":" + scratchLabels[i]!;
            }
            let b = multiDegBlocks.get(key);
            if (b === undefined) {
                b = numBlocks++;
                multiDegBlocks.set(key, b);
            }
            initClass[s] = b;
        }
    }

    // 2. Build Valmari refinable partition data structures
    const elems = new Int32Array(n);
    const loc = new Int32Array(n);
    const sclass = initClass;
    const first = new Int32Array(n);
    const past = new Int32Array(n);
    const blockSizes = new Int32Array(numBlocks);

    for (let s = 0; s < n; s++) {
        blockSizes[sclass[s]!]!++;
    }
    let offset = 0;
    for (let b = 0; b < numBlocks; b++) {
        first[b] = offset;
        offset += blockSizes[b]!;
        past[b] = offset;
    }
    const writeCursor = first.slice(0, numBlocks);
    for (let s = 0; s < n; s++) {
        const b = sclass[s]!;
        const pos = writeCursor[b]!;
        writeCursor[b] = pos + 1;
        elems[pos] = s;
        loc[s] = pos;
    }

    // 3. Build inverse transition CSR: target -> (pred, densePairId)
    const invOffset = new Int32Array(n + 1);
    for (let e = 0; e < m; e++) {
        invOffset[arcTarget[e]! + 1]!++;
    }
    for (let s = 1; s <= n; s++) {
        invOffset[s] = invOffset[s]! + invOffset[s - 1]!;
    }
    const invCursor = invOffset.slice();
    const invPred = new Int32Array(m);
    const invLabel = new Int32Array(m);
    const pairToDense = new Map<number, number>();
    let densePairCount = 0;
    for (let s = 0; s < n; s++) {
        const start = stateOffset[s]!;
        const end = stateOffset[s + 1]!;
        for (let e = start; e < end; e++) {
            const t = arcTarget[e]!;
            const pos = invCursor[t]!;
            invCursor[t] = pos + 1;
            invPred[pos] = s;
            const pairKey = arcIn[e]! * 65536 + arcOut[e]!;
            let denseId = pairToDense.get(pairKey);
            if (denseId === undefined) {
                denseId = densePairCount++;
                pairToDense.set(pairKey, denseId);
            }
            invLabel[pos] = denseId;
        }
    }

    // 4. Hopcroft / Valmari partition refinement loop (O(1) flat array label buckets)
    const workQueue = new Int32Array(n * 2 + 16);
    let qHead = 0;
    let qTail = 0;
    for (let b = 0; b < numBlocks; b++) {
        workQueue[qTail++] = b;
    }

    const markedCount = new Int32Array(n);
    const touchedBlocks = new Int32Array(n);
    const labelHead = new Int32Array(densePairCount).fill(-1);
    const touchedLabels = new Int32Array(densePairCount);
    const bufPred = new Int32Array(m);
    const bufNext = new Int32Array(m);

    while (qHead < qTail) {
        const splitBlock = workQueue[qHead++]!;
        const bFirst = first[splitBlock]!;
        const bPast = past[splitBlock]!;

        // Gather all incoming arcs into splitBlock grouped by dense pair ID
        let bufLen = 0;
        let touchedLabelCount = 0;
        for (let k = bFirst; k < bPast; k++) {
            const t = elems[k]!;
            const iStart = invOffset[t]!;
            const iEnd = invOffset[t + 1]!;
            for (let e = iStart; e < iEnd; e++) {
                const lbl = invLabel[e]!;
                const p = invPred[e]!;
                const head = labelHead[lbl]!;
                if (head === -1) {
                    touchedLabels[touchedLabelCount++] = lbl;
                }
                bufPred[bufLen] = p;
                bufNext[bufLen] = head;
                labelHead[lbl] = bufLen;
                bufLen++;
            }
        }

        // Refine blocks for each incoming label
        for (let li = 0; li < touchedLabelCount; li++) {
            const lbl = touchedLabels[li]!;
            let idx = labelHead[lbl]!;
            labelHead[lbl] = -1;
            let touchedBlockCount = 0;

            while (idx !== -1) {
                const p = bufPred[idx]!;
                idx = bufNext[idx]!;
                const b = sclass[p]!;
                const f = first[b]!;
                const pa = past[b]!;
                if (pa - f <= 1) continue; // singleton block cannot split

                const mc = markedCount[b]!;
                const targetPos = f + mc;
                const pos = loc[p]!;
                if (pos >= targetPos) {
                    if (pos !== targetPos) {
                        const other = elems[targetPos]!;
                        elems[targetPos] = p;
                        elems[pos] = other;
                        loc[p] = targetPos;
                        loc[other] = pos;
                    }
                    markedCount[b] = mc + 1;
                    if (mc === 0) {
                        touchedBlocks[touchedBlockCount++] = b;
                    }
                }
            }

            for (let ti = 0; ti < touchedBlockCount; ti++) {
                const b = touchedBlocks[ti]!;
                const mc = markedCount[b]!;
                markedCount[b] = 0;
                const f = first[b]!;
                const pa = past[b]!;
                const sz = pa - f;
                if (mc > 0 && mc < sz) {
                    const newB = numBlocks++;
                    if (mc <= sz - mc) {
                        // Marked half is smaller -> becomes newB
                        first[newB] = f;
                        past[newB] = f + mc;
                        first[b] = f + mc;
                    } else {
                        // Unmarked half is smaller -> becomes newB
                        first[newB] = f + mc;
                        past[newB] = pa;
                        past[b] = f + mc;
                    }
                    const nf = first[newB]!;
                    const np = past[newB]!;
                    for (let k = nf; k < np; k++) {
                        sclass[elems[k]!] = newB;
                    }
                    workQueue[qTail++] = newB;
                }
            }
        }
    }

    if (numBlocks === n && startState === 0) {
        return fst;
    }

    // 5. Build minimized CSR FST, placing startState's block at index 0
    const startBlock = sclass[startState]!;
    const blockToNew = new Int32Array(numBlocks).fill(-1);
    let nextNew = 0;
    blockToNew[startBlock] = nextNew++;
    for (let b = 0; b < numBlocks; b++) {
        if (blockToNew[b] === -1) {
            blockToNew[b] = nextNew++;
        }
    }

    const repOfNew = new Int32Array(numBlocks);
    for (let b = 0; b < numBlocks; b++) {
        repOfNew[blockToNew[b]!] = elems[first[b]!]!;
    }

    const newIsFinal = new Uint8Array(numBlocks);
    const newStateOffset = new Int32Array(numBlocks + 1);
    let totalArcs = 0;
    for (let ns = 0; ns < numBlocks; ns++) {
        const rep = repOfNew[ns]!;
        newIsFinal[ns] = isFinal[rep]!;
        newStateOffset[ns] = totalArcs;
        totalArcs += stateOffset[rep + 1]! - stateOffset[rep]!;
    }
    newStateOffset[numBlocks] = totalArcs;

    const newIn = new Uint16Array(totalArcs);
    const newOut = new Uint16Array(totalArcs);
    const newTarget = new Int32Array(totalArcs);
    let write = 0;
    for (let ns = 0; ns < numBlocks; ns++) {
        const rep = repOfNew[ns]!;
        const start = stateOffset[rep]!;
        const end = stateOffset[rep + 1]!;
        for (let e = start; e < end; e++) {
            newIn[write] = arcIn[e]!;
            newOut[write] = arcOut[e]!;
            newTarget[write] = blockToNew[sclass[arcTarget[e]!]!]!;
            write++;
        }
    }

    return {
        symbols: fst.symbols,
        startState: 0,
        stateCount: numBlocks,
        isFinal: newIsFinal,
        stateOffset: newStateOffset,
        arcIn: newIn,
        arcOut: newOut,
        arcTarget: newTarget,
    };
}

/**
 * Drops unused symbols from the symbol table (equivalent to foma's `compact sigma`).
 */
export function compactSymbols(fst: CsrFst): CsrFst {
    const symCount = fst.symbols.length;
    const used = new Uint8Array(symCount);
    used[0] = 1; // epsilon is always symbol 0
    for (let e = 0; e < fst.arcIn.length; e++) {
        used[fst.arcIn[e]!] = 1;
        used[fst.arcOut[e]!] = 1;
    }

    const oldToNew = new Uint16Array(symCount);
    const newSymbols: string[] = [];
    for (let i = 0; i < symCount; i++) {
        if (used[i] === 1) {
            oldToNew[i] = newSymbols.length;
            newSymbols.push(fst.symbols[i]!);
        }
    }

    if (newSymbols.length === symCount) {
        return fst;
    }

    const newIn = new Uint16Array(fst.arcIn.length);
    const newOut = new Uint16Array(fst.arcOut.length);
    for (let e = 0; e < fst.arcIn.length; e++) {
        newIn[e] = oldToNew[fst.arcIn[e]!]!;
        newOut[e] = oldToNew[fst.arcOut[e]!]!;
    }

    return {
        symbols: newSymbols,
        startState: fst.startState,
        stateCount: fst.stateCount,
        isFinal: fst.isFinal,
        stateOffset: fst.stateOffset,
        arcIn: newIn,
        arcOut: newOut,
        arcTarget: fst.arcTarget,
    };
}
