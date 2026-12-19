/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Compact Compressed-Sparse-Row (CSR) FST representation and builder.
 */

export interface CsrFst {
    readonly symbols: readonly string[];
    readonly startState: number;
    readonly stateCount: number;
    readonly isFinal: Uint8Array;
    readonly stateOffset: Int32Array;
    readonly arcIn: Uint16Array;
    readonly arcOut: Uint16Array;
    readonly arcTarget: Int32Array;
}

export class FstBuilder {
    readonly symbols: string[];
    private readonly symbolMap: Map<string, number>;
    startState = 0;

    private stateCap: number;
    stateCount = 0;
    private head: Int32Array;
    private finalFlags: Uint8Array;

    private arcCap: number;
    arcCount = 0;
    private arcNext: Int32Array;
    private arcIn: Uint16Array;
    private arcOut: Uint16Array;
    private arcTarget: Int32Array;

    constructor(
        initialSymbols?: readonly string[],
        initialStates: number = 1024,
        initialArcs: number = 4096,
    ) {
        this.symbols = initialSymbols ? Array.from(initialSymbols) : [""];
        if (this.symbols.length === 0 || this.symbols[0] !== "") {
            this.symbols.unshift("");
        }
        this.symbolMap = new Map<string, number>();
        for (let i = 0; i < this.symbols.length; i++) {
            this.symbolMap.set(this.symbols[i]!, i);
        }

        this.stateCap = Math.max(16, initialStates);
        this.head = new Int32Array(this.stateCap).fill(-1);
        this.finalFlags = new Uint8Array(this.stateCap);

        this.arcCap = Math.max(16, initialArcs);
        this.arcNext = new Int32Array(this.arcCap);
        this.arcIn = new Uint16Array(this.arcCap);
        this.arcOut = new Uint16Array(this.arcCap);
        this.arcTarget = new Int32Array(this.arcCap);
    }

    internSymbol(sym: string): number {
        let id = this.symbolMap.get(sym);
        if (id === undefined) {
            id = this.symbols.length;
            this.symbols.push(sym);
            this.symbolMap.set(sym, id);
        }
        return id;
    }

    getSymbolId(sym: string): number {
        return this.symbolMap.get(sym) ?? -1;
    }

    addState(isFinal: boolean = false): number {
        const id = this.stateCount;
        if (id === this.stateCap) {
            const nextCap = this.stateCap * 2;
            const newHead = new Int32Array(nextCap).fill(-1);
            newHead.set(this.head);
            this.head = newHead;

            const newFinal = new Uint8Array(nextCap);
            newFinal.set(this.finalFlags);
            this.finalFlags = newFinal;
            this.stateCap = nextCap;
        }
        this.stateCount = id + 1;
        this.head[id] = -1;
        this.finalFlags[id] = isFinal ? 1 : 0;
        return id;
    }

    setFinal(state: number, isFinal: boolean = true): void {
        this.finalFlags[state] = isFinal ? 1 : 0;
    }

    addArc(from: number, symIn: number, symOut: number, to: number): void {
        const idx = this.arcCount;
        if (idx === this.arcCap) {
            const nextCap = this.arcCap * 2;
            const newNext = new Int32Array(nextCap);
            newNext.set(this.arcNext);
            this.arcNext = newNext;

            const newIn = new Uint16Array(nextCap);
            newIn.set(this.arcIn);
            this.arcIn = newIn;

            const newOut = new Uint16Array(nextCap);
            newOut.set(this.arcOut);
            this.arcOut = newOut;

            const newTarget = new Int32Array(nextCap);
            newTarget.set(this.arcTarget);
            this.arcTarget = newTarget;

            this.arcCap = nextCap;
        }
        this.arcCount = idx + 1;
        this.arcIn[idx] = symIn;
        this.arcOut[idx] = symOut;
        this.arcTarget[idx] = to;
        this.arcNext[idx] = this.head[from]!;
        this.head[from] = idx;
    }

    buildCsr(): CsrFst {
        const n = this.stateCount;
        const m = this.arcCount;
        const stateOffset = new Int32Array(n + 1);
        const outIn = new Uint16Array(m);
        const outOut = new Uint16Array(m);
        const outTarget = new Int32Array(m);

        const head = this.head;
        const arcNext = this.arcNext;
        const arcIn = this.arcIn;
        const arcOut = this.arcOut;
        const arcTarget = this.arcTarget;

        let pos = 0;
        for (let s = 0; s < n; s++) {
            stateOffset[s] = pos;
            // Count outgoing arcs for state s, then write in insertion order
            let count = 0;
            for (let e = head[s]!; e !== -1; e = arcNext[e]!) {
                count++;
            }
            let writeIdx = pos + count - 1;
            for (let e = head[s]!; e !== -1; e = arcNext[e]!) {
                outIn[writeIdx] = arcIn[e]!;
                outOut[writeIdx] = arcOut[e]!;
                outTarget[writeIdx] = arcTarget[e]!;
                writeIdx--;
            }
            pos += count;
        }
        stateOffset[n] = pos;

        return {
            symbols: this.symbols.slice(),
            startState: this.startState,
            stateCount: n,
            isFinal: this.finalFlags.slice(0, n),
            stateOffset,
            arcIn: outIn,
            arcOut: outOut,
            arcTarget: outTarget,
        };
    }
}
