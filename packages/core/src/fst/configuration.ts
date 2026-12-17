/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko (src/fst/Configuration.cpp).
 * Original Code Copyright (C) 2012 Harri Pitkänen <hatapitk@iki.fi>.
 */

export class Configuration {
    readonly bufferSize: number;
    stackDepth = 0;
    flagDepth = 0;
    inputDepth = 0;
    inputLength = 0;

    readonly stateIndexStack: Uint32Array;
    readonly currentTransitionStack: Uint32Array;
    readonly inputSymbolStack: Uint16Array;
    readonly outputSymbolStack: Uint16Array;
    readonly reqMaskLo: Uint32Array;
    readonly reqMaskHi: Uint32Array;

    readonly currentFlagValues: Uint16Array;
    readonly updatedFlagValue: Uint16Array;
    readonly updatedFlagFeature: Uint16Array;

    constructor(flagDiacriticFeatureCount: number, bufferSize: number) {
        this.bufferSize = bufferSize;
        this.stateIndexStack = new Uint32Array(bufferSize);
        this.currentTransitionStack = new Uint32Array(bufferSize);
        this.inputSymbolStack = new Uint16Array(bufferSize);
        this.outputSymbolStack = new Uint16Array(bufferSize);
        this.reqMaskLo = new Uint32Array(bufferSize + 1);
        this.reqMaskHi = new Uint32Array(bufferSize + 1);
        this.currentFlagValues = new Uint16Array(flagDiacriticFeatureCount);
        this.updatedFlagValue = new Uint16Array(
            flagDiacriticFeatureCount > 0 ? bufferSize : 0,
        );
        this.updatedFlagFeature = new Uint16Array(
            flagDiacriticFeatureCount > 0 ? bufferSize : 0,
        );
    }
}
